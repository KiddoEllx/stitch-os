//! Deterministic palettes for the full post-mask RGBA8 crop. Projects saved
//! before version 10 keep weighted median cut. New limits use distinct peaks.
use image::RgbaImage;
use std::collections::BTreeSet;

type Rgb = [u8; 3];

#[derive(Default, Clone)]
struct Bin {
    key: Rgb,
    weight: u64,
    sums: [u64; 3],
}

impl Bin {
    fn add(&mut self, other: &Self) {
        self.weight += other.weight;
        for (sum, n) in self.sums.iter_mut().zip(other.sums) {
            *sum += n;
        }
    }

    fn mean(&self) -> Rgb {
        self.sums
            .map(|sum| ((sum + self.weight / 2) / self.weight) as u8)
    }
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
        let mut total = Bin::default();
        for bin in &self.bins {
            total.add(bin);
        }
        total.mean()
    }
}

/// Dense histogram. 5 bits per axis, with exact alpha × 8-bit channel sums.
fn histogram(image: &RgbaImage) -> Vec<Bin> {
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
    bins
}

/// Frozen: saved version 7 to 9 projects and their hidden colors depend on it.
fn median_cut(mut bins: Vec<Bin>, limit: usize) -> Vec<Rgb> {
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

/// Start from the color peaks that are both common and far from each other, so
/// a small shape outranks the shades of a large area and its blended edges.
fn distinct(bins: &[Bin], limit: usize) -> Vec<Rgb> {
    struct Peak {
        weight: u64,
        color: Rgb,
        distance: u32,
    }
    // Noise spreads a flat color over several bins. Weigh each bin with its neighbors.
    let mut peaks = Vec::new();
    for bin in bins.iter().filter(|b| b.weight > 0) {
        let [r, g, b] = bin
            .key
            .map(|k| usize::from(k.saturating_sub(1))..=usize::from(k + 1).min(31));
        let mut near = Bin::default();
        for r in r {
            for g in g.clone() {
                for b in b.clone() {
                    near.add(&bins[(r << 10) | (g << 5) | b]);
                }
            }
        }
        peaks.push(Peak {
            weight: near.weight,
            color: near.mean(),
            distance: u32::MAX,
        });
    }
    // The heaviest peak first, as all distances start equal. Then the largest
    // weight × distance⁴. Ties keep the lexicographically first bin.
    let mut colors = Vec::with_capacity(limit);
    while colors.len() < limit {
        let score = |p: &Peak| u128::from(p.weight) * u128::from(p.distance).pow(2);
        let Some(peak) = peaks.iter().min_by_key(|p| std::cmp::Reverse(score(p))) else {
            break;
        };
        if peak.distance == 0 {
            break;
        }
        let color = peak.color;
        colors.push(color);
        for p in &mut peaks {
            p.distance = p.distance.min(distance(p.color, color));
        }
    }
    // Move each color to the mean of the bins nearest to it.
    for _ in 0..4 {
        colors.sort_unstable();
        let mut groups = vec![Bin::default(); colors.len()];
        for bin in bins.iter().filter(|b| b.weight > 0) {
            groups[nearest(bin.mean(), &colors)].add(bin);
        }
        for (color, group) in colors.iter_mut().zip(&groups) {
            if group.weight > 0 {
                *color = group.mean();
            }
        }
    }
    colors.sort_unstable();
    colors.dedup();
    colors
}

fn distance(a: Rgb, b: Rgb) -> u32 {
    let square = |c: usize| u32::from(a[c].abs_diff(b[c])).pow(2);
    square(0) + square(1) + square(2)
}

fn nearest(rgb: Rgb, colors: &[Rgb]) -> usize {
    let mut best = 0;
    let mut closest = u32::MAX;
    for (i, &color) in colors.iter().enumerate() {
        let d = distance(rgb, color);
        // Palette is RGB sorted. Equal distances keep the lexicographically first.
        if d < closest {
            best = i;
            closest = d;
        }
    }
    best
}

pub fn apply(
    image: &mut RgbaImage,
    limit: u8,
    keep_distinct: bool,
) -> Result<Vec<Rgb>, &'static str> {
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
    let bins = histogram(image);
    let colors = if keep_distinct {
        distinct(&bins, limit)
    } else {
        median_cut(bins, limit)
    };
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
pub(crate) mod tests {
    use super::*;
    use image::Rgba;

    const CREAM: Rgb = [244, 239, 226];
    const TURQUOISE: Rgb = [29, 211, 187];
    const NAVY: Rgb = [0, 0, 128];
    const ORANGE: Rgb = [255, 108, 70];

    // The logo of defect P3-1, with edges blended over one pixel. `grain` adds
    // repeatable noise of up to that many levels to every channel.
    pub(crate) fn logo(navy_height: f64, grain: u32) -> RgbaImage {
        let color = |x: f64, y: f64| {
            if (x - 850.).powi(2) + (y - 300.).powi(2) < 90_f64.powi(2) {
                ORANGE
            } else if (200.3..700.6).contains(&x) && (150.4..450.7).contains(&y) {
                TURQUOISE
            } else if (60.3..140.6).contains(&x) && (200.4..200.4 + navy_height).contains(&y) {
                NAVY
            } else {
                CREAM
            }
        };
        let mut seed = 31_u32;
        RgbaImage::from_fn(1000, 600, |x, y| {
            let mut sum = [0_u32; 3];
            for i in 0..16 {
                let at = |n: u32, step: u32| f64::from(n) + (f64::from(step) + 0.5) / 4.;
                for (total, c) in sum.iter_mut().zip(color(at(x, i % 4), at(y, i / 4))) {
                    *total += u32::from(c);
                }
            }
            let [r, g, b] = sum.map(|total| {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let noise = (seed >> 16) % (2 * grain + 1);
                (total / 16 + noise).saturating_sub(grain).min(255) as u8
            });
            Rgba([r, g, b, 255])
        })
    }

    fn samples(image: &RgbaImage) -> [Rgb; 4] {
        [(10, 10), (400, 300), (100, 205), (850, 300)].map(|(x, y)| {
            let [r, g, b, _] = image.get_pixel(x, y).0;
            [r, g, b]
        })
    }

    #[test]
    fn distinct_rule_keeps_different_shapes_apart() {
        for (navy_height, grain) in [(200., 0), (200., 12), (6., 0), (6., 12)] {
            let image = logo(navy_height, grain);
            for limit in [4, 5, 6, 8, 16, 32] {
                let mut output = image.clone();
                let colors = apply(&mut output, limit, true).unwrap();
                assert!(colors.len() <= usize::from(limit));
                assert!(colors.is_sorted());
                // Every shape stays close to its own color, so no two can match.
                for (found, expected) in samples(&output)
                    .into_iter()
                    .zip([CREAM, TURQUOISE, NAVY, ORANGE])
                {
                    assert!(
                        distance(found, expected) < 20 * 20,
                        "{found:?} for {expected:?}, limit {limit}, navy {navy_height}, grain {grain}"
                    );
                }
            }
        }
    }

    #[test]
    fn distinct_rule_ignores_pixel_order_and_keeps_alpha() {
        let image = logo(200., 12);
        let turned = image::imageops::rotate180(&image);
        let mut first = image.clone();
        let mut second = turned;
        let colors = apply(&mut first, 6, true).unwrap();
        assert_eq!(apply(&mut second, 6, true).unwrap(), colors);
        assert_eq!(image::imageops::rotate180(&second), first);
        // Four colors over a limit of two, one barely visible and one hidden.
        let mut image = RgbaImage::from_fn(8, 1, |x, _| {
            Rgba(match x {
                0..3 => [0, 0, 0, 255],
                3..6 => [255, 255, 255, 200],
                6 => [40, 0, 0, 1],
                _ => [9, 200, 9, 0],
            })
        });
        assert_eq!(apply(&mut image, 2, true).unwrap(), [[0; 3], [255; 3]]);
        let alphas: Vec<_> = image.pixels().map(|p| p[3]).collect();
        assert_eq!(alphas, [255, 255, 255, 200, 200, 200, 1, 0]);
        assert_eq!(image.get_pixel(6, 0).0, [0, 0, 0, 1]);
        assert_eq!(image.get_pixel(7, 0).0, [9, 200, 9, 0]);
    }

    // Saved version 7 to 9 projects must keep these pixels, including the defect.
    #[test]
    fn median_cut_stays_frozen_for_saved_projects() {
        let mut image = logo(200., 0);
        let colors = apply(&mut image, 4, false).unwrap();
        let [cream, turquoise, navy, orange] = samples(&image);
        assert_eq!(turquoise, navy);
        assert_eq!(
            colors,
            [
                [26, 191, 181],
                [116, 191, 193],
                [244, 239, 226],
                [255, 109, 71]
            ]
        );
        assert_eq!(
            [turquoise, cream, orange],
            [colors[0], colors[2], colors[3]]
        );
    }

    #[test]
    fn stable_palette_and_exact_mapping() {
        for keep_distinct in [false, true] {
            for order in [[0, 2, 252, 254], [254, 252, 2, 0], [0, 2, 252, 254]] {
                let mut image = RgbaImage::from_fn(4, 1, |x, _| {
                    let c = order[x as usize];
                    Rgba([c, c, c, 255])
                });
                assert_eq!(
                    apply(&mut image, 2, keep_distinct).unwrap(),
                    [[1; 3], [253; 3]]
                );
                for (p, value) in image.pixels().zip(order) {
                    let c = if value < 128 { 1 } else { 253 };
                    assert_eq!(p.0, [c, c, c, 255]);
                }
            }
        }
        assert_eq!(nearest([2; 3], &[[1; 3], [3; 3]]), 0);
    }

    #[test]
    fn exact_budget_empty_hidden_and_alpha_weighting() {
        for keep_distinct in [false, true] {
            let hidden = [33, 75, 211, 0];
            let mut image = RgbaImage::from_pixel(4, 1, Rgba(hidden));
            let empty = image.clone();
            assert!(apply(&mut image, 2, keep_distinct).unwrap().is_empty());
            assert_eq!(image, empty);
            for (i, p) in [[0, 0, 0, 3], [6, 2, 4, 1], [255, 255, 255, 255]]
                .into_iter()
                .enumerate()
            {
                image.put_pixel(i as u32, 0, Rgba(p));
            }
            let before = image.clone();
            for n in [0, 1, 33, 255] {
                assert!(apply(&mut image, n, keep_distinct).is_err());
            }
            for n in [3, 32] {
                assert_eq!(
                    apply(&mut image, n, keep_distinct).unwrap(),
                    [[0; 3], [6, 2, 4], [255; 3]]
                );
                assert_eq!(image, before);
            }
            assert_eq!(
                apply(&mut image, 2, keep_distinct).unwrap(),
                [[2, 1, 1], [255; 3]]
            );
            assert_eq!(image.get_pixel(0, 0).0, [2, 1, 1, 3]);
            assert_eq!(image.get_pixel(1, 0).0, [2, 1, 1, 1]);
            assert_eq!(image.get_pixel(3, 0).0, hidden);
        }
    }
}
