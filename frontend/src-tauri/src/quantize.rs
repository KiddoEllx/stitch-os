//! Deterministic weighted median cut on the full post-mask RGBA8 crop.
use image::RgbaImage;
use std::collections::BTreeSet;

type Rgb = [u8; 3];

#[derive(Default, Clone)]
struct Bin {
    key: Rgb,
    weight: u64,
    sums: [u64; 3],
}

struct Group {
    bins: Vec<Bin>,
    axis: usize,
    weight: u64,
    score: u64,
}

impl Group {
    fn new(bins: Vec<Bin>) -> Self {
        let mut low = [31; 3];
        let mut high = [0; 3];
        let mut weight = 0;
        for bin in &bins {
            weight += bin.weight;
            for c in 0..3 {
                low[c] = low[c].min(bin.key[c]);
                high[c] = high[c].max(bin.key[c]);
            }
        }
        // First longest axis wins (R, then G, then B).
        let range = |c: usize| u64::from(high[c] - low[c]);
        let axis = (0..3).min_by_key(|&c| std::cmp::Reverse(range(c))).unwrap();
        Self {
            bins,
            axis,
            weight,
            score: weight * range(axis),
        }
    }

    fn split(mut self) -> (Self, Self) {
        self.bins
            .sort_unstable_by_key(|b| (b.key[self.axis], b.key));
        // Cut after the first bin reaching half the weight, keeping both sides nonempty.
        let mut prefix = 0;
        let cut = self
            .bins
            .iter()
            .position(|b| {
                prefix += b.weight;
                prefix * 2 >= self.weight
            })
            .unwrap()
            + 1;
        let upper = self.bins.split_off(cut.min(self.bins.len() - 1));
        (Self::new(self.bins), Self::new(upper))
    }

    fn mean(&self) -> Rgb {
        std::array::from_fn(|c| {
            let sum: u64 = self.bins.iter().map(|b| b.sums[c]).sum();
            ((sum + self.weight / 2) / self.weight) as u8
        })
    }
}

fn palette(image: &RgbaImage, limit: usize) -> Vec<Rgb> {
    // 5 bits per axis for splitting only. Accumulate exact alpha × 8-bit channels.
    let mut bins = vec![Bin::default(); 1 << 15];
    for &[r, g, b, a] in image.as_raw().as_chunks::<4>().0 {
        if a == 0 {
            continue;
        }
        let rgb = [r, g, b];
        let key = rgb.map(|c| c >> 3);
        let index = key.into_iter().fold(0usize, |n, c| (n << 5) | c as usize);
        let bin = &mut bins[index];
        bin.key = key;
        bin.weight += u64::from(a);
        for (sum, c) in bin.sums.iter_mut().zip(rgb) {
            *sum += u64::from(c) * u64::from(a);
        }
    }
    bins.retain(|b| b.weight > 0);
    let mut groups = vec![Group::new(bins)];
    while groups.len() < limit {
        // Highest weight × range, ties go to the earliest group in split order.
        let i = groups
            .iter()
            .enumerate()
            .min_by_key(|(_, g)| std::cmp::Reverse(g.score))
            .unwrap()
            .0;
        if groups[i].score == 0 {
            break;
        }
        let (lower, upper) = groups.remove(i).split();
        groups.insert(i, upper);
        groups.insert(i, lower);
    }
    let mut colors: Vec<_> = groups.iter().map(Group::mean).collect();
    colors.sort_unstable();
    colors.dedup();
    colors
}

fn nearest([r, g, b]: Rgb, colors: &[Rgb]) -> usize {
    let mut best = 0;
    let mut distance = u32::MAX;
    let square = |a: u8, b: u8| u32::from(a.abs_diff(b)).pow(2);
    for (i, &[x, y, z]) in colors.iter().enumerate() {
        let d = square(r, x) + square(g, y) + square(b, z);
        // Palette is RGB sorted. Equal distances keep the lexicographically first.
        if d < distance {
            best = i;
            distance = d;
        }
    }
    best
}

pub fn apply(image: &mut RgbaImage, limit: u8) -> Result<Vec<Rgb>, &'static str> {
    if !(2..=32).contains(&limit) {
        return Err("Invalid color limit.");
    }
    let limit = usize::from(limit);
    // Check exact RGB before binning, including distinct colors sharing a bin.
    let mut exact = BTreeSet::new();
    for &[r, g, b, a] in image.as_raw().as_chunks::<4>().0 {
        if a != 0 && exact.insert([r, g, b]) && exact.len() > limit {
            break;
        }
    }
    if exact.len() <= limit {
        return Ok(exact.into_iter().collect());
    }
    let colors = palette(image, limit);
    let mut used = [false; 32];
    for p in image.as_mut().as_chunks_mut::<4>().0 {
        if p[3] == 0 {
            continue;
        }
        let i = nearest([p[0], p[1], p[2]], &colors);
        used[i] = true;
        p[..3].copy_from_slice(&colors[i]);
    }
    Ok(colors
        .into_iter()
        .zip(used)
        .filter_map(|(c, active)| active.then_some(c))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn stable_palette_and_exact_mapping() {
        for order in [[0, 2, 252, 254], [254, 252, 2, 0], [0, 2, 252, 254]] {
            let mut image = RgbaImage::from_fn(4, 1, |x, _| {
                let c = order[x as usize];
                Rgba([c, c, c, 255])
            });
            assert_eq!(apply(&mut image, 2).unwrap(), [[1; 3], [253; 3]]);
            for (p, value) in image.pixels().zip(order) {
                let c = if value < 128 { 1 } else { 253 };
                assert_eq!(p.0, [c, c, c, 255]);
            }
        }
        assert_eq!(nearest([2; 3], &[[1; 3], [3; 3]]), 0);
    }

    #[test]
    fn exact_budget_empty_hidden_and_alpha_weighting() {
        let hidden = [33, 75, 211, 0];
        let mut image = RgbaImage::from_pixel(4, 1, Rgba(hidden));
        let empty = image.clone();
        assert!(apply(&mut image, 2).unwrap().is_empty());
        assert_eq!(image, empty);
        for (i, p) in [[0, 0, 0, 3], [6, 2, 4, 1], [255, 255, 255, 255]]
            .into_iter()
            .enumerate()
        {
            image.put_pixel(i as u32, 0, Rgba(p));
        }
        let before = image.clone();
        for n in [0, 1, 33, 255] {
            assert!(apply(&mut image, n).is_err());
        }
        for n in [3, 32] {
            assert_eq!(apply(&mut image, n).unwrap(), [[0; 3], [6, 2, 4], [255; 3]]);
            assert_eq!(image, before);
        }
        assert_eq!(apply(&mut image, 2).unwrap(), [[2, 1, 1], [255; 3]]);
        assert_eq!(image.get_pixel(0, 0).0, [2, 1, 1, 3]);
        assert_eq!(image.get_pixel(1, 0).0, [2, 1, 1, 1]);
        assert_eq!(image.get_pixel(3, 0).0, hidden);
    }
}
