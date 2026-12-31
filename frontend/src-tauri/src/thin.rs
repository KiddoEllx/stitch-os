//! Reassign color areas too narrow for the minimum width, on full-resolution labels.
use crate::separation::TRANSPARENT;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cleaned {
    pub changed: u32,
    /// Thin pixels that no surviving color can reach. They keep their color.
    pub left: u32,
}

const SETTLED: u8 = 0;
const THIN: u8 = 1;
const PENDING: u8 = 2;

pub fn valid(size: u8) -> bool {
    matches!(size, 3 | 5 | 7)
}

fn neighbors(i: usize, width: usize, len: usize) -> impl Iterator<Item = usize> {
    [
        (!i.is_multiple_of(width)).then(|| i - 1),
        (!(i + 1).is_multiple_of(width)).then(|| i + 1),
        (i >= width).then(|| i - width),
        (i + width < len).then(|| i + width),
    ]
    .into_iter()
    .flatten()
}

/// Mark visible pixels that no size x size square of their own label covers.
/// Squares must fit inside the crop.
fn classify(labels: &[u8], width: usize, size: u8) -> Vec<u8> {
    let mut state = vec![SETTLED; labels.len()];
    // Side of the largest uniform square ending at each pixel, capped at size.
    let mut above = vec![0_u8; width];
    for (y, row) in labels.chunks_exact(width).enumerate() {
        let mut diagonal = 0;
        for x in 0..width {
            let label = row[x];
            let up = above[x];
            above[x] = if label == TRANSPARENT {
                0
            } else if x > 0
                && y > 0
                && row[x - 1] == label
                && labels[(y - 1) * width + x] == label
                && labels[(y - 1) * width + x - 1] == label
            {
                size.min(1 + diagonal.min(up).min(above[x - 1]))
            } else {
                1
            };
            diagonal = up;
            state[y * width + x] = u8::from(above[x] == size);
        }
    }
    // Spread each lower-right corner over its whole square, in two linear passes.
    let mut below = vec![0_u8; width];
    for (marks, row) in state
        .chunks_exact_mut(width)
        .zip(labels.chunks_exact(width))
        .rev()
    {
        let mut right = 0_u8;
        for x in (0..width).rev() {
            right = if marks[x] == 1 {
                size
            } else {
                right.saturating_sub(1)
            };
            below[x] = if right > 0 {
                size
            } else {
                below[x].saturating_sub(1)
            };
            marks[x] = if below[x] == 0 && row[x] != TRANSPARENT {
                THIN
            } else {
                SETTLED
            };
        }
    }
    state
}

/// Labels are palette indices, so the smaller label wins equal distances.
pub fn clean(labels: &mut [u8], width: usize, size: u8) -> Cleaned {
    let mut state = classify(labels, width, size);
    let mut cleaned = Cleaned {
        changed: 0,
        left: 0,
    };
    let mut current = Vec::new();
    let mut colors = Vec::new();
    // First ring: thin pixels touching a surviving color. Labels stay untouched
    // until the whole ring is known, so scan order cannot matter.
    for i in 0..labels.len() {
        if state[i] != THIN {
            continue;
        }
        cleaned.left += 1;
        let color = neighbors(i, width, labels.len())
            .filter(|&j| state[j] == SETTLED && labels[j] != TRANSPARENT)
            .map(|j| labels[j])
            .min();
        if let Some(color) = color {
            current.push(i as u32);
            colors.push(color);
        }
    }
    for (&i, color) in current.iter().zip(colors) {
        let i = i as usize;
        cleaned.changed += u32::from(labels[i] != color);
        labels[i] = color;
        state[i] = SETTLED;
    }
    // Every later ring takes the smallest label among neighbors one step closer.
    let mut next: Vec<(u32, u8)> = Vec::new();
    while !current.is_empty() {
        cleaned.left -= current.len() as u32;
        for &i in &current {
            for j in neighbors(i as usize, width, labels.len()) {
                if state[j] == THIN {
                    state[j] = PENDING;
                    next.push((j as u32, labels[j]));
                    labels[j] = labels[i as usize];
                } else if state[j] == PENDING {
                    labels[j] = labels[j].min(labels[i as usize]);
                }
            }
        }
        current.clear();
        for (i, before) in next.drain(..) {
            cleaned.changed += u32::from(labels[i as usize] != before);
            state[i as usize] = SETTLED;
            current.push(i);
        }
    }
    cleaned
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(rows: &[&str], size: u8) -> (Vec<String>, Cleaned) {
        let mut labels: Vec<u8> = rows
            .iter()
            .flat_map(|row| row.bytes())
            .map(|c| if c == b'.' { TRANSPARENT } else { c - b'0' })
            .collect();
        let cleaned = clean(&mut labels, rows[0].len(), size);
        let out = labels
            .chunks(rows[0].len())
            .map(|row| {
                row.iter()
                    .map(|&n| {
                        if n == TRANSPARENT {
                            '.'
                        } else {
                            (b'0' + n) as char
                        }
                    })
                    .collect()
            })
            .collect();
        (out, cleaned)
    }

    #[test]
    fn removes_a_line_between_two_colors_and_keeps_the_minimum_width() {
        let (out, cleaned) = run(&["0002111"; 4], 3);
        // The line is equally near both colors. Palette order decides.
        assert_eq!(out, ["0000111"; 4]);
        assert_eq!(
            cleaned,
            Cleaned {
                changed: 4,
                left: 0
            }
        );
        let (out, cleaned) = run(&["00022111"; 4], 3);
        assert_eq!(out, ["00001111"; 4]);
        assert_eq!(cleaned.changed, 8);
        for (row, size) in [("000222111", 3), ("000002222211111", 5)] {
            let rows = vec![row; size as usize];
            let (out, cleaned) = run(&rows, size);
            assert_eq!(out, rows);
            assert_eq!(
                cleaned,
                Cleaned {
                    changed: 0,
                    left: 0
                }
            );
        }
        // Three pixels survive at 3 but not at 5.
        assert_eq!(run(&["0000022211111"; 5], 5).0, ["0000000111111"; 5]);
    }

    #[test]
    fn transparency_blocks_spreading_and_unreachable_specks_stay() {
        let rows = ["000.22", "0001.2", "000...", "..1..."];
        let (out, cleaned) = run(&rows, 3);
        assert_eq!(out, ["000.22", "0000.2", "000...", "..0..."]);
        assert_eq!(
            cleaned,
            Cleaned {
                changed: 2,
                left: 3
            }
        );
        // No square fits, so nothing survives and nothing changes.
        let small = ["0101", "1010"];
        assert_eq!(
            run(&small, 3),
            (
                small.map(String::from).to_vec(),
                Cleaned {
                    changed: 0,
                    left: 8
                }
            )
        );
        assert_eq!(
            run(&["..", ".."], 7).1,
            Cleaned {
                changed: 0,
                left: 0
            }
        );
    }

    // Compare the linear passes and spreading with the written rule, applied naively.
    #[test]
    fn matches_the_rule_on_noise_and_repeats_exactly() {
        let mut seed = 39_u32;
        let mut random = |n: u32| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 16) % n
        };
        for round in 0..60 {
            let (w, h) = (1 + random(24) as usize, 1 + random(24) as usize);
            let size = [3, 5, 7][round % 3];
            let mut labels = vec![0_u8; w * h];
            for _ in 0..14 {
                let (x, y) = (random(w as u32) as usize, random(h as u32) as usize);
                let (a, b) = (1 + random(11) as usize, 1 + random(11) as usize);
                let color = [0, 1, 2, 3, TRANSPARENT][random(5) as usize];
                for v in y..h.min(y + b) {
                    labels[v * w + x..v * w + w.min(x + a)].fill(color);
                }
            }
            let n = usize::from(size);
            let mut survives = vec![false; w * h];
            for y in 0..(h + 1).saturating_sub(n) {
                for x in 0..(w + 1).saturating_sub(n) {
                    let square: Vec<_> = (0..n * n).map(|k| (y + k / n) * w + x + k % n).collect();
                    let color = labels[y * w + x];
                    if color != TRANSPARENT && square.iter().all(|&i| labels[i] == color) {
                        for i in square {
                            survives[i] = true;
                        }
                    }
                }
            }
            // Relax (distance, label) until stable: nearest first, then palette order.
            let mut best: Vec<_> = (0..w * h)
                .map(|i| survives[i].then_some((0_u32, labels[i])))
                .collect();
            loop {
                let mut stable = true;
                for i in 0..w * h {
                    if labels[i] == TRANSPARENT || survives[i] {
                        continue;
                    }
                    let near = neighbors(i, w, w * h)
                        .filter_map(|j| best[j].map(|(d, c)| (d + 1, c)))
                        .min();
                    if near.is_some() && (best[i].is_none() || near < best[i]) {
                        best[i] = near;
                        stable = false;
                    }
                }
                if stable {
                    break;
                }
            }
            let expected: Vec<_> = (0..w * h)
                .map(|i| best[i].map_or(labels[i], |(_, c)| c))
                .collect();
            let counts = Cleaned {
                changed: (0..w * h).filter(|&i| expected[i] != labels[i]).count() as u32,
                left: (0..w * h)
                    .filter(|&i| labels[i] != TRANSPARENT && best[i].is_none())
                    .count() as u32,
            };
            for _ in 0..2 {
                let mut actual = labels.clone();
                assert_eq!(clean(&mut actual, w, size), counts);
                assert_eq!(actual, expected);
            }
        }
    }
}
