//! Trace one color label into closed boundaries on the pixel grid.
//!
//! Knows labels and a scale only, nothing about images, placement, the UI or
//! files. Corners are whole pixel edges, so every crossing test is exact.
//! Pixels connect through their sides. Boundaries may meet at a corner, but
//! never cross or share an edge.
use crate::separation::TRANSPARENT;

pub const MAX_AREAS: usize = 20_000;
/// Corners before simplification, which bounds the working memory.
pub const MAX_CORNERS: usize = 4_000_000;
/// Corners in the result, which bounds the response and the drawing.
pub const MAX_POINTS: usize = 100_000;
/// Comparisons in one trace. Ordinary artwork stays far below.
const MAX_WORK: u64 = 2_000_000_000;
/// Split conflicts at their farthest corner first, then restore them fully.
const GENTLE_ROUNDS: usize = 16;
const MAX_ROUNDS: usize = 64;
/// A thread is about 0.4 mm wide, so stitches close a smaller hole anyway.
const PINHOLE_MM2: f64 = 0.1;
/// Side of a search cell in pixels.
const CELL: usize = 16;

const TOO_MANY_AREAS: &str =
    "This color has too many separate areas. Raise the smallest area, reduce noise or set a minimum color width.";
const TOO_DETAILED: &str =
    "This color has too much detail to trace. Reduce noise, set a minimum color width or use fewer colors.";
const TOO_MANY_POINTS: &str =
    "The outline has too many points. Raise the simplification tolerance or the smallest area.";
const UNSAFE: &str =
    "Simplification would make boundaries cross. Use a smaller simplification tolerance.";

/// Pixel edges, counted from the top left of the crop.
pub type Corner = [u16; 2];

#[derive(Clone, Copy, Debug)]
pub struct Options {
    pub min_area_mm2: f64,
    pub tolerance_mm: f64,
    /// Millimeters per source pixel along X and Y.
    pub scale: [f64; 2],
}

#[derive(Debug, Default, PartialEq)]
pub struct Area {
    pub exterior: Vec<Corner>,
    pub holes: Vec<Vec<Corner>>,
}

#[derive(Debug, Default, PartialEq)]
pub struct Traced {
    pub areas: Vec<Area>,
    /// Areas smaller than the minimum.
    pub ignored: u32,
    /// Sections kept closer to the pixels so that no boundary crosses.
    pub repaired: u32,
    /// See-through holes that were too small to keep.
    pub filled: u32,
}

/// Number the connected areas of a color from 1 in reading order. Zero marks
/// every other pixel. The second list holds the pixel count of each area.
fn areas(labels: &[u8], width: usize, color: u8) -> (Vec<u32>, Vec<u32>) {
    let mut plane = vec![0_u32; labels.len()];
    let mut parent = vec![0_u32];
    fn root(parent: &mut [u32], mut n: u32) -> u32 {
        while parent[n as usize] != n {
            parent[n as usize] = parent[parent[n as usize] as usize];
            n = parent[n as usize];
        }
        n
    }
    for i in 0..labels.len() {
        if labels[i] != color {
            continue;
        }
        let left = if i % width > 0 { plane[i - 1] } else { 0 };
        let up = if i >= width { plane[i - width] } else { 0 };
        plane[i] = match (left, up) {
            (0, 0) => {
                parent.push(parent.len() as u32);
                parent.len() as u32 - 1
            }
            (n, 0) | (0, n) => n,
            (a, b) if a == b => a,
            (a, b) => {
                let (a, b) = (root(&mut parent, a), root(&mut parent, b));
                parent[a.max(b) as usize] = a.min(b);
                a.min(b)
            }
        };
    }
    // A root is the smallest number of its area, so reading order survives.
    let mut counts = Vec::new();
    for n in 1..parent.len() {
        let above = parent[n] as usize;
        parent[n] = if above == n {
            counts.push(0);
            counts.len() as u32
        } else {
            parent[above]
        };
    }
    for id in &mut plane {
        *id = parent[*id as usize];
        if *id > 0 {
            counts[*id as usize - 1] += 1;
        }
    }
    (plane, counts)
}

/// Add see-through holes that `tiny` accepts to the area around them. Returns
/// the area of each filled hole. Anything else inside, the edge of the crop or
/// a second area beside it keeps a hole open, so areas never join.
fn fill_pinholes(
    labels: &[u8],
    width: usize,
    plane: &mut [u32],
    counts: &mut [u32],
    tiny: impl Fn(u32) -> bool,
) -> Vec<u32> {
    const OPEN: u32 = u32::MAX;
    let (gaps, sizes) = areas(labels, width, TRANSPARENT);
    let mut owners: Vec<_> = sizes
        .iter()
        .map(|&n| if tiny(n) { 0 } else { OPEN })
        .collect();
    for (i, &gap) in gaps.iter().enumerate() {
        if gap == 0 || owners[gap as usize - 1] == OPEN {
            continue;
        }
        let x = i % width;
        let owner = &mut owners[gap as usize - 1];
        for next in [
            (x > 0).then(|| i - 1),
            (x + 1 < width).then_some(i + 1),
            i.checked_sub(width),
            Some(i + width).filter(|&n| n < labels.len()),
        ] {
            match next {
                Some(n) if gaps[n] == gap => {}
                Some(n) if plane[n] > 0 && (*owner == 0 || *owner == plane[n]) => {
                    *owner = plane[n];
                }
                _ => *owner = OPEN,
            }
        }
    }
    for (id, &gap) in plane.iter_mut().zip(&gaps) {
        if gap > 0 && owners[gap as usize - 1] != OPEN {
            *id = owners[gap as usize - 1];
            counts[*id as usize - 1] += 1;
        }
    }
    owners.retain(|&n| n != OPEN);
    owners
}

#[derive(Clone, Copy)]
struct Vertex {
    at: Corner,
    /// Another boundary passes through this corner.
    touch: bool,
}

struct Ring {
    start: usize,
    end: usize,
    area: u32,
}

struct Boundaries {
    vertices: Vec<Vertex>,
    rings: Vec<Ring>,
}

/// Follow every boundary of the kept areas with the area on the right. The
/// first ring of an area is its exterior, because reading order meets it first.
fn boundaries(
    plane: &[u32],
    width: usize,
    kept: impl Fn(u32) -> bool,
) -> Result<Boundaries, &'static str> {
    let height = plane.len() / width;
    let at = |x: isize, y: isize| {
        if x < 0 || y < 0 || x >= width as isize || y >= height as isize {
            0
        } else {
            plane[y as usize * width + x as usize]
        }
    };
    // Every boundary runs along the top of at least one of its pixels.
    let mut seen = vec![0_u64; plane.len().div_ceil(64)];
    let mut out = Boundaries {
        vertices: Vec::new(),
        rings: Vec::new(),
    };
    for first in 0..plane.len() {
        let id = plane[first];
        if id == 0
            || (first >= width && plane[first - width] == id)
            || seen[first / 64] >> (first % 64) & 1 == 1
            || !kept(id)
        {
            continue;
        }
        let start = out.vertices.len();
        let origin = ((first % width) as isize, (first / width) as isize);
        let (mut x, mut y) = origin;
        let (mut dx, mut dy) = (1_isize, 0_isize);
        loop {
            if dx == 1 {
                let i = y as usize * width + x as usize;
                seen[i / 64] |= 1 << (i % 64);
            }
            x += dx;
            y += dy;
            // The pixels ahead. Down is positive, so right of (1, 0) is (0, 1).
            let ahead = |side: isize| {
                let (sx, sy) = (-dy * side, dx * side);
                at(x + (dx + sx - 1) / 2, y + (dy + sy - 1) / 2)
            };
            let (left, right) = (ahead(-1), ahead(1));
            // At a corner contact, turning left around the same area splits its
            // ring there, so that every ring passes each corner only once.
            let touch = if left == id {
                (dx, dy) = (dy, -dx);
                right != id
            } else if right == id {
                continue;
            } else {
                (dx, dy) = (-dy, dx);
                left != 0 && kept(left)
            };
            if out.vertices.len() == MAX_CORNERS {
                return Err(TOO_DETAILED);
            }
            out.vertices.push(Vertex {
                at: [x as u16, y as u16],
                touch,
            });
            if (x, y) == origin && (dx, dy) == (1, 0) {
                break;
            }
        }
        out.rings.push(Ring {
            start,
            end: out.vertices.len(),
            area: id,
        });
    }
    Ok(out)
}

fn cross(o: Corner, a: Corner, b: Corner) -> i64 {
    let d = |p: Corner, c: usize| i64::from(p[c]) - i64::from(o[c]);
    d(a, 0) * d(b, 1) - d(a, 1) * d(b, 0)
}

/// Whether two sections meet anywhere other than at one common end.
fn conflict([a, b]: [Corner; 2], [c, d]: [Corner; 2]) -> bool {
    let apart = |k: usize| a[k].max(b[k]) < c[k].min(d[k]) || c[k].max(d[k]) < a[k].min(b[k]);
    if apart(0) || apart(1) {
        return false;
    }
    // Two sections from one corner overlap only in the same direction.
    let shared = |p: Corner, q: Corner, r: Corner| {
        let d = |c: Corner, k: usize| i64::from(c[k]) - i64::from(p[k]);
        cross(p, q, r) == 0 && d(q, 0) * d(r, 0) + d(q, 1) * d(r, 1) > 0
    };
    match (a == c, a == d, b == c, b == d) {
        (true, _, _, true) | (_, true, true, _) => true,
        (true, ..) => shared(a, b, d),
        (_, true, ..) => shared(a, b, c),
        (_, _, true, _) => shared(b, a, d),
        (.., true) => shared(b, a, c),
        _ => {
            // With overlapping boxes this also covers collinear contact.
            let sides = |p, q, r, s| cross(p, q, r).signum() * cross(p, q, s).signum() <= 0;
            sides(a, b, c, d) && sides(c, d, a, b)
        }
    }
}

/// Exact counterclockwise rank of a direction, without angles.
fn turn_order(center: Corner, rays: [Corner; 4]) -> [usize; 4] {
    let mut order = [0, 1, 2, 3];
    let lower = |p: Corner| p[1] < center[1] || (p[1] == center[1] && p[0] < center[0]);
    order.sort_by(|&i, &j| {
        lower(rays[i])
            .cmp(&lower(rays[j]))
            .then_with(|| 0.cmp(&cross(center, rays[i], rays[j])))
    });
    let first = order.iter().position(|&i| i == 0).unwrap();
    order.rotate_left(first);
    order
}

/// A straight section that replaces the corners between two kept ones. Its
/// last corner counts past the end of the ring where the section wraps.
#[derive(Clone, Copy)]
struct Section {
    ring: u32,
    from: u32,
    to: u32,
    fresh: bool,
}

/// Items by search cell, stored flat.
struct Cells {
    starts: Vec<u32>,
    items: Vec<u32>,
}

impl Cells {
    fn new(cells: usize, visit: impl Fn(&mut dyn FnMut(usize, u32))) -> Self {
        let mut starts = vec![0_u32; cells + 1];
        visit(&mut |cell, _| starts[cell + 1] += 1);
        for i in 0..cells {
            starts[i + 1] += starts[i];
        }
        let mut next = starts.clone();
        let mut items = vec![0; starts[cells] as usize];
        visit(&mut |cell, item| {
            items[next[cell] as usize] = item;
            next[cell] += 1;
        });
        Self { starts, items }
    }

    fn get(&self, cell: usize) -> &[u32] {
        &self.items[self.starts[cell] as usize..self.starts[cell + 1] as usize]
    }
}

struct Simplifier<'a> {
    source: &'a Boundaries,
    keep: Vec<bool>,
    scale: [f64; 2],
    limit: f64,
    /// Comparisons left.
    budget: std::cell::Cell<u64>,
    /// Search cells per row and in total.
    columns: usize,
    cells: usize,
}

impl Simplifier<'_> {
    /// Count work before doing it, so no input can run for long.
    fn charge(&self, work: usize) -> Result<(), &'static str> {
        let left = self.budget.get().checked_sub(work as u64);
        self.budget.set(left.ok_or(TOO_DETAILED)?);
        Ok(())
    }

    fn index(&self, ring: u32, i: u32) -> usize {
        let Ring { start, end, .. } = self.source.rings[ring as usize];
        start + i as usize % (end - start)
    }

    fn corner(&self, ring: u32, i: u32) -> Corner {
        self.source.vertices[self.index(ring, i)].at
    }

    fn ends(&self, s: &Section) -> [Corner; 2] {
        [self.corner(s.ring, s.from), self.corner(s.ring, s.to)]
    }

    /// Squared distance in square millimeters from a corner to a section.
    fn distance(&self, p: Corner, [a, b]: [Corner; 2]) -> f64 {
        let d = |q: Corner, k: usize| (f64::from(q[k]) - f64::from(a[k])) * self.scale[k];
        let (px, py, bx, by) = (d(p, 0), d(p, 1), d(b, 0), d(b, 1));
        let length = bx * bx + by * by;
        let t = if length > 0. {
            ((px * bx + py * by) / length).clamp(0., 1.)
        } else {
            0.
        };
        (px - t * bx).powi(2) + (py - t * by).powi(2)
    }

    /// The farthest corner that a section leaves out. Ties keep the first.
    fn farthest(&self, s: &Section) -> Result<Option<(u32, f64)>, &'static str> {
        self.charge((s.to - s.from) as usize)?;
        let ends = self.ends(s);
        let mut best = None;
        let mut most = -1.;
        for i in s.from + 1..s.to {
            let d = self.distance(self.corner(s.ring, i), ends);
            if d > most {
                most = d;
                best = Some((i, d));
            }
        }
        Ok(best)
    }

    /// Douglas-Peucker. Every left-out corner ends within the tolerance of its
    /// section, and so does the boundary between them, because the distance to
    /// a straight section is convex.
    fn reduce(&mut self, section: Section) -> Result<(), &'static str> {
        let mut stack = vec![section];
        while let Some(s) = stack.pop() {
            if let Some((i, d)) = self.farthest(&s)? {
                if d > self.limit {
                    let index = self.index(s.ring, i);
                    self.keep[index] = true;
                    stack.extend([Section { from: i, ..s }, Section { to: i, ..s }]);
                }
            }
        }
        Ok(())
    }

    /// Keep one more corner of a section, or all of them.
    fn refine(&mut self, s: Section, fully: bool) -> Result<(), &'static str> {
        if fully {
            for i in s.from + 1..s.to {
                let index = self.index(s.ring, i);
                self.keep[index] = true;
            }
        } else if let Some((i, _)) = self.farthest(&s)? {
            let index = self.index(s.ring, i);
            self.keep[index] = true;
            self.reduce(Section { to: i, ..s })?;
            self.reduce(Section { from: i, ..s })?;
        }
        Ok(())
    }

    /// Sections between the kept corners, in ring order.
    fn sections(&self, ring: u32, out: &mut Vec<Section>) {
        let Ring { start, end, .. } = self.source.rings[ring as usize];
        let n = (end - start) as u32;
        let Some(first) = (0..n).find(|&i| self.keep[start + i as usize]) else {
            return;
        };
        let mut from = first;
        for to in first + 1..=first + n {
            if self.keep[self.index(ring, to)] {
                out.push(Section {
                    ring,
                    from,
                    to,
                    fresh: true,
                });
                from = to;
            }
        }
    }

    fn cell(&self, [x, y]: Corner) -> usize {
        usize::from(y) / CELL * self.columns + usize::from(x) / CELL
    }

    /// Visit every cell that a section passes through, or a few more.
    fn cover(&self, s: &Section, mut visit: impl FnMut(usize)) {
        let [a, b] = self.ends(s).map(|p| p.map(f64::from));
        let (top, bottom) = if a[1] <= b[1] { (a, b) } else { (b, a) };
        let side = CELL as f64;
        for row in (top[1] / side) as usize..=(bottom[1] / side) as usize {
            let (mut low, mut high) = (a[0].min(b[0]), a[0].max(b[0]));
            if top[1] < bottom[1] {
                let x = |y: f64| {
                    let t = (y.clamp(top[1], bottom[1]) - top[1]) / (bottom[1] - top[1]);
                    top[0] + t * (bottom[0] - top[0])
                };
                let (p, q) = (x(row as f64 * side), x((row + 1) as f64 * side));
                // One pixel of margin absorbs rounding.
                low = low.max(p.min(q) - 1.);
                high = high.min(p.max(q) + 1.);
            }
            for column in (low / side) as usize..=(high / side) as usize {
                visit(row * self.columns + column);
            }
        }
    }

    /// Whether replacing the corners of a section moves a point across it.
    fn sweeps(&self, s: &Section, p: Corner) -> Result<bool, &'static str> {
        let ends = self.ends(s);
        if ends.contains(&p) || self.distance(p, ends) > self.limit * (1. + 1e-9) {
            return Ok(false);
        }
        self.charge((s.to - s.from) as usize)?;
        let mut inside = false;
        let mut previous = ends[1];
        for i in s.from..=s.to {
            let next = self.corner(s.ring, i);
            if (previous[1] > p[1]) != (next[1] > p[1]) {
                let right = cross(previous, next, p) > 0;
                inside ^= right == (next[1] > previous[1]);
            }
            previous = next;
        }
        Ok(inside)
    }

    /// Mark the sections that break a boundary. Unchanged boundaries cannot
    /// conflict, so at least one marked section can always be refined.
    fn check(&self, sections: &[Section], touches: &[[u32; 2]]) -> Result<Vec<bool>, &'static str> {
        let mut bad = vec![false; sections.len()];
        let simplified = |i: usize| sections[i].to - sections[i].from > 1;
        // The first section of each ring, then the end.
        let mut bounds = vec![0_usize];
        for i in 1..=sections.len() {
            if i == sections.len() || sections[i].ring != sections[i - 1].ring {
                bounds.push(i);
            }
        }
        // A ring must keep its direction and a positive area.
        for pair in bounds.windows(2) {
            let range = pair[0]..pair[1];
            if !sections[range.clone()].iter().any(|s| s.fresh) {
                continue;
            }
            let ring = &self.source.rings[sections[pair[0]].ring as usize];
            let original = doubled_area(
                self.source.vertices[ring.start..ring.end]
                    .iter()
                    .map(|v| v.at),
            );
            let now = doubled_area(
                sections[range.clone()]
                    .iter()
                    .map(|s| self.corner(s.ring, s.from)),
            );
            if now.signum() != original.signum() {
                range.for_each(|i| bad[i] = simplified(i));
            }
        }
        let crossings = Cells::new(self.cells, |add| {
            for (i, s) in sections.iter().enumerate() {
                self.cover(s, |cell| add(cell, i as u32));
            }
        });
        for cell in 0..self.cells {
            let items = crossings.get(cell);
            self.charge(items.len() * items.len() / 2)?;
            for (n, &i) in items.iter().enumerate() {
                let i = i as usize;
                let ends = self.ends(&sections[i]);
                for &j in &items[n + 1..] {
                    let j = j as usize;
                    if (sections[i].fresh || sections[j].fresh)
                        && (simplified(i) || simplified(j))
                        && conflict(ends, self.ends(&sections[j]))
                    {
                        bad[i] |= simplified(i);
                        bad[j] |= simplified(j);
                    }
                }
            }
        }
        // Where two boundaries meet at a corner, each must stay on its side.
        let position = |vertex: u32| {
            let ring = self
                .source
                .rings
                .partition_point(|r| r.end <= vertex as usize);
            let local = vertex - self.source.rings[ring].start as u32;
            let range = bounds[ring]..bounds[ring + 1];
            let n = (self.source.rings[ring].end - self.source.rings[ring].start) as u32;
            let first = sections[range.start].from;
            let key = if local < first { local + n } else { local };
            let out = range.start + sections[range.clone()].partition_point(|s| s.from < key);
            let into = if out == range.start { range.end } else { out } - 1;
            (ring as u32, local + n, into, out)
        };
        for &[a, b] in touches {
            let (ring_a, at_a, into_a, out_a) = position(a);
            let (ring_b, at_b, into_b, out_b) = position(b);
            let around = [into_a, out_a, into_b, out_b];
            if !around.iter().any(|&i| sections[i].fresh) {
                continue;
            }
            let center = self.source.vertices[a as usize].at;
            let before = [
                self.corner(ring_a, at_a - 1),
                self.corner(ring_a, at_a + 1),
                self.corner(ring_b, at_b - 1),
                self.corner(ring_b, at_b + 1),
            ];
            let after = [
                self.ends(&sections[into_a])[0],
                self.ends(&sections[out_a])[1],
                self.ends(&sections[into_b])[0],
                self.ends(&sections[out_b])[1],
            ];
            if turn_order(center, before) != turn_order(center, after) {
                for i in around {
                    bad[i] |= simplified(i);
                }
            }
        }
        // Without crossings, one corner tells on which side a whole ring lies.
        if self.source.rings.len() > 1 {
            let marks = Cells::new(self.cells, |add| {
                for (ring, &i) in bounds[..bounds.len() - 1].iter().enumerate() {
                    add(
                        self.cell(self.corner(ring as u32, sections[i].from)),
                        ring as u32,
                    );
                }
            });
            for (i, s) in sections.iter().enumerate() {
                if !s.fresh || !simplified(i) || bad[i] {
                    continue;
                }
                let mut low = [u16::MAX; 2];
                let mut high = [0; 2];
                for n in s.from..=s.to {
                    let p = self.corner(s.ring, n);
                    for k in 0..2 {
                        low[k] = low[k].min(p[k]);
                        high[k] = high[k].max(p[k]);
                    }
                }
                let [left, top] = low.map(|n| usize::from(n) / CELL);
                let [right, bottom] = high.map(|n| usize::from(n) / CELL);
                self.charge((bottom - top + 1) * (right - left + 1))?;
                'search: for row in top..=bottom {
                    for column in left..=right {
                        let rings = marks.get(row * self.columns + column);
                        self.charge(rings.len())?;
                        for &ring in rings.iter().filter(|&&ring| ring != s.ring) {
                            let first = &sections[bounds[ring as usize]];
                            if self.sweeps(s, self.corner(ring, first.from))? {
                                bad[i] = true;
                                break 'search;
                            }
                        }
                    }
                }
            }
        }
        Ok(bad)
    }
}

fn doubled_area(corners: impl Iterator<Item = Corner> + Clone) -> i64 {
    let next = corners.clone().cycle().skip(1);
    corners
        .zip(next)
        .map(|(a, b)| i64::from(a[0]) * i64::from(b[1]) - i64::from(b[0]) * i64::from(a[1]))
        .sum()
}

/// Choose the corners to keep and count the sections that needed repair.
fn simplify(
    source: &Boundaries,
    width: usize,
    height: usize,
    tolerance: f64,
    scale: [f64; 2],
    budget: u64,
) -> Result<(Vec<bool>, u32), &'static str> {
    let columns = width / CELL + 1;
    let mut simplifier = Simplifier {
        source,
        // Two boundaries that meet at a corner keep meeting there.
        keep: source.vertices.iter().map(|v| v.touch).collect(),
        scale,
        limit: tolerance * tolerance,
        budget: budget.into(),
        columns,
        cells: columns * (height / CELL + 1),
    };
    let mut touches: Vec<_> = (0..source.vertices.len() as u32)
        .filter(|&i| source.vertices[i as usize].touch)
        .collect();
    touches.sort_unstable_by_key(|&i| (source.vertices[i as usize].at, i));
    let touches: Vec<[u32; 2]> = touches.as_chunks::<2>().0.to_vec();
    let mut sections = Vec::new();
    for ring in 0..source.rings.len() as u32 {
        // Two corners far apart, so the reading order leaves no mark.
        let Ring { start, end, .. } = source.rings[ring as usize];
        let mut anchor = 0;
        for _ in 0..2 {
            let whole = Section {
                ring,
                from: anchor,
                to: anchor + (end - start) as u32,
                fresh: true,
            };
            if let Some((i, _)) = simplifier.farthest(&whole)? {
                anchor = i % (end - start) as u32;
                simplifier.keep[start + anchor as usize] = true;
            }
        }
        sections.clear();
        simplifier.sections(ring, &mut sections);
        for s in &sections {
            simplifier.reduce(*s)?;
        }
    }
    sections.clear();
    for ring in 0..source.rings.len() as u32 {
        simplifier.sections(ring, &mut sections);
    }
    let mut repaired = 0;
    for round in 0..MAX_ROUNDS {
        let bad = simplifier.check(&sections, &touches)?;
        if !bad.contains(&true) {
            return Ok((simplifier.keep, repaired));
        }
        let mut next = Vec::with_capacity(sections.len());
        let mut parts = Vec::new();
        for (s, bad) in sections.iter().zip(bad) {
            if !bad {
                next.push(Section { fresh: false, ..*s });
                continue;
            }
            repaired += 1;
            simplifier.refine(*s, round >= GENTLE_ROUNDS)?;
            parts.clear();
            let mut from = s.from;
            for to in s.from + 1..=s.to {
                if simplifier.keep[simplifier.index(s.ring, to)] {
                    parts.push(Section { from, to, ..*s });
                    from = to;
                }
            }
            next.extend(parts.iter().map(|p| Section { fresh: true, ..*p }));
        }
        sections = next;
    }
    Err(UNSAFE)
}

pub fn trace(
    labels: &[u8],
    width: usize,
    color: u8,
    options: Options,
) -> Result<Traced, &'static str> {
    let Options {
        min_area_mm2,
        tolerance_mm,
        scale,
    } = options;
    if width == 0
        || !labels.len().is_multiple_of(width)
        || width.max(labels.len() / width) > usize::from(u16::MAX)
        || color == TRANSPARENT
        || !scale.iter().all(|n| n.is_finite() && *n > 0.)
        || !(min_area_mm2.is_finite() && min_area_mm2 >= 0.)
        || !(tolerance_mm.is_finite() && tolerance_mm >= 0.)
    {
        return Err("Invalid trace settings.");
    }
    let height = labels.len() / width;
    let (mut plane, mut counts) = areas(labels, width, color);
    // An area of exactly the minimum stays, whatever the scale rounds to.
    let pixel = scale[0] * scale[1] * (1. + 1e-9);
    // Without a smallest area the outline stays exact.
    let pinhole = PINHOLE_MM2.min(min_area_mm2);
    let filled = if pixel < pinhole && labels.contains(&TRANSPARENT) {
        let tiny = |n: u32| f64::from(n) * pixel < pinhole;
        fill_pinholes(labels, width, &mut plane, &mut counts, tiny)
    } else {
        Vec::new()
    };
    let kept = |id: u32| f64::from(counts[id as usize - 1]) * pixel >= min_area_mm2;
    let total = (1..=counts.len() as u32).filter(|&id| kept(id)).count();
    if total > MAX_AREAS {
        return Err(TOO_MANY_AREAS);
    }
    let filled = filled.into_iter().filter(|&id| kept(id)).count() as u32;
    let source = boundaries(&plane, width, kept)?;
    drop(plane);
    // Every boundary keeps at least three corners. Refuse before the work.
    if 3 * source.rings.len() > MAX_POINTS {
        return Err(TOO_MANY_POINTS);
    }
    let (keep, repaired) = if tolerance_mm > 0. && total > 0 {
        simplify(&source, width, height, tolerance_mm, scale, MAX_WORK)?
    } else {
        (vec![true; source.vertices.len()], 0)
    };
    if keep.iter().filter(|&&k| k).count() > MAX_POINTS {
        return Err(TOO_MANY_POINTS);
    }
    let mut traced = Traced {
        areas: Vec::with_capacity(total),
        ignored: (counts.len() - total) as u32,
        repaired,
        filled,
    };
    // Reading order meets each exterior before its holes, but areas interleave.
    let mut index = vec![u32::MAX; counts.len()];
    for ring in &source.rings {
        let corners = (ring.start..ring.end)
            .filter(|&i| keep[i])
            .map(|i| source.vertices[i].at)
            .collect();
        let slot = &mut index[ring.area as usize - 1];
        if *slot == u32::MAX {
            *slot = traced.areas.len() as u32;
            traced.areas.push(Area {
                exterior: corners,
                holes: Vec::new(),
            });
        } else {
            traced.areas[*slot as usize].holes.push(corners);
        }
    }
    Ok(traced)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    const EXACT: Options = Options {
        min_area_mm2: 0.,
        tolerance_mm: 0.,
        scale: [1., 1.],
    };

    fn plane(rows: &[&str]) -> (Vec<u8>, usize) {
        let labels = rows
            .iter()
            .flat_map(|row| row.bytes().map(|b| u8::from(b == b'#')))
            .collect();
        (labels, rows[0].len())
    }

    fn rings(area: &Area) -> impl Iterator<Item = &Vec<Corner>> {
        std::iter::once(&area.exterior).chain(&area.holes)
    }

    /// Pixels inside an exterior and outside its holes.
    fn pixels(area: &Area) -> i64 {
        let doubled = |ring: &Vec<Corner>| doubled_area(ring.iter().copied()).abs();
        (doubled(&area.exterior) - area.holes.iter().map(doubled).sum::<i64>()) / 2
    }

    fn noise(seed: &mut u32, limit: u32) -> u32 {
        *seed ^= *seed << 13;
        *seed ^= *seed >> 17;
        *seed ^= *seed << 5;
        *seed % limit
    }

    /// Blobs of random rectangles with some single-pixel noise.
    fn blobs(seed: &mut u32, width: usize, height: usize) -> Vec<u8> {
        let mut labels = vec![0; width * height];
        for _ in 0..4 + noise(seed, 10) {
            let value = noise(seed, 3).min(1) as u8;
            let x = noise(seed, width as u32) as usize;
            let y = noise(seed, height as u32) as usize;
            let (w, h) = (noise(seed, 12) as usize + 1, noise(seed, 12) as usize + 1);
            for row in labels.chunks_exact_mut(width).skip(y).take(h) {
                row.iter_mut().skip(x).take(w).for_each(|n| *n = value);
            }
        }
        let specks = noise(seed, 8);
        for n in &mut labels {
            *n ^= u8::from(noise(seed, 100) < specks);
        }
        labels
    }

    fn inside(ring: &[Corner], x: f64, y: f64) -> bool {
        let next = ring.iter().cycle().skip(1);
        ring.iter().zip(next).fold(false, |inside, (a, b)| {
            let [ax, ay, bx, by] = [a[0], a[1], b[0], b[1]].map(f64::from);
            inside ^ ((ay > y) != (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay))
        })
    }

    #[test]
    fn a_square_with_a_hole_has_84_pixels() {
        let labels: Vec<u8> = (0..144)
            .map(|i| {
                let (x, y) = (i % 12, i / 12);
                let inner = (4..8).contains(&x) && (4..8).contains(&y);
                u8::from((1..11).contains(&x) && (1..11).contains(&y) && !inner)
            })
            .collect();
        let traced = trace(&labels, 12, 1, EXACT).unwrap();
        assert_eq!(traced.ignored, 0);
        let [area] = &traced.areas[..] else {
            panic!("{traced:?}")
        };
        assert_eq!(area.exterior, [[11, 1], [11, 11], [1, 11], [1, 1]]);
        // The hole runs the other way.
        assert_eq!(area.holes, [[[8, 8], [8, 4], [4, 4], [4, 8]]]);
        assert_eq!(pixels(area), 84);
        // The rest of the image is the frame and the hole.
        let rest = trace(&labels, 12, 0, EXACT).unwrap();
        assert_eq!(rest.areas.iter().map(pixels).collect::<Vec<_>>(), [44, 16]);
    }

    #[test]
    fn corner_contact_separates_areas_and_closes_holes() {
        let (labels, width) = plane(&["#.", ".#"]);
        for color in [0, 1] {
            let traced = trace(&labels, width, color, EXACT).unwrap();
            assert_eq!(traced.areas.len(), 2);
            assert!(traced
                .areas
                .iter()
                .all(|a| a.exterior.len() == 4 && a.holes.is_empty() && pixels(a) == 1));
        }
        // One area meets itself at the middle. The enclosed pixel is a hole.
        let (labels, width) = plane(&["###", "#.#", "##.", "###"]);
        let traced = trace(&labels, width, 1, EXACT).unwrap();
        assert_eq!(traced.areas.len(), 1);
        assert_eq!(traced.areas[0].holes.len(), 1);
        assert_eq!(pixels(&traced.areas[0]), 10);
        // Two holes that meet at a corner stay two simple boundaries.
        let (labels, width) = plane(&["####", "#.##", "##.#", "####"]);
        let traced = trace(&labels, width, 1, EXACT).unwrap();
        assert_eq!(traced.areas[0].holes.len(), 2);
        assert_eq!(pixels(&traced.areas[0]), 14);
    }

    #[test]
    fn exact_boundaries_redraw_every_pixel_of_random_planes() {
        let mut seed = 41;
        for n in 0..300 {
            let (w, h) = (1 + n % 23, 1 + n % 17);
            let labels: Vec<u8> = (0..w * h)
                .map(|_| match noise(&mut seed, 9) {
                    0 => TRANSPARENT,
                    n => (n % 3) as u8,
                })
                .collect();
            for color in 0..4 {
                let traced = trace(&labels, w, color, EXACT).unwrap();
                let count = labels.iter().filter(|&&l| l == color).count() as i64;
                assert_eq!(traced.areas.iter().map(pixels).sum::<i64>(), count);
                for (i, &label) in labels.iter().enumerate() {
                    let (x, y) = ((i % w) as f64 + 0.5, (i / w) as f64 + 0.5);
                    let owners = traced
                        .areas
                        .iter()
                        .filter(|a| rings(a).filter(|r| inside(r, x, y)).count() % 2 == 1)
                        .count();
                    assert_eq!(owners, usize::from(label == color));
                }
                for ring in traced.areas.iter().flat_map(rings) {
                    let corners: HashSet<_> = ring.iter().collect();
                    assert_eq!(corners.len(), ring.len());
                }
                assert_eq!(trace(&labels, w, color, EXACT).unwrap(), traced);
            }
        }
    }

    #[test]
    fn small_areas_are_counted_and_left_out() {
        let (labels, width) = plane(&["##.#", "##..", "...#", "##.#"]);
        let run = |min_area_mm2, scale| {
            let options = Options {
                min_area_mm2,
                scale,
                ..EXACT
            };
            let traced = trace(&labels, width, 1, options).unwrap();
            (traced.areas.len(), traced.ignored)
        };
        assert_eq!(run(0., [1., 1.]), (4, 0));
        assert_eq!(run(2., [1., 1.]), (3, 1));
        assert_eq!(run(2.01, [1., 1.]), (1, 3));
        // Exactly the minimum stays, although 0.1 x 0.3 x 4 is not exact.
        assert_eq!(run(0.12, [0.1, 0.3]), (1, 3));
        assert_eq!(run(5., [1., 1.]), (0, 4));
    }

    #[test]
    fn only_tiny_see_through_holes_are_filled() {
        // '#' is the traced color, 'o' another one and '.' see-through.
        let run = |rows: &[&str], min_area_mm2, side| {
            let labels: Vec<u8> = rows
                .iter()
                .flat_map(|row| row.bytes())
                .map(|b| match b {
                    b'#' => 1,
                    b'o' => 2,
                    _ => TRANSPARENT,
                })
                .collect();
            let options = Options {
                min_area_mm2,
                scale: [side; 2],
                ..EXACT
            };
            let traced = trace(&labels, rows[0].len(), 1, options).unwrap();
            let holes: usize = traced.areas.iter().map(|a| a.holes.len()).sum();
            let size: i64 = traced.areas.iter().map(pixels).sum();
            (traced.areas.len(), holes, traced.filled, size)
        };
        // The last pixel of a narrowing gap touches the rest at a corner only.
        let tip = ["#######", "####.##", "###.###", "##..###", "#..####"];
        assert_eq!(run(&tip, 1., 0.2), (1, 0, 1, 30));
        assert_eq!(run(&tip, 0., 0.2), (1, 1, 0, 29));
        // Two of them that touch each other.
        let pair = ["####", "#.##", "##.#", "####"];
        assert_eq!(run(&pair, 0.5, 0.2), (1, 0, 2, 16));
        // A filled pixel helps its area to reach the smallest area.
        let ring = ["###", "#.#", "###"];
        assert_eq!(run(&ring, 0.085, 0.1), (1, 0, 1, 9));
        // Below 0.1 mm² only, and never above the smallest area.
        let two = ["#####", "#..##", "#####"];
        assert_eq!(run(&two, 0.5, 0.2), (1, 0, 1, 15));
        assert_eq!(run(&two, 0.5, 0.05_f64.sqrt()), (1, 1, 0, 13));
        assert_eq!(run(&two, 0.09, 0.2), (1, 0, 1, 15));
        assert_eq!(run(&two, 0.08, 0.2), (1, 1, 0, 13));
        // Another color, an island and the edge of the crop keep a hole open.
        for rows in [
            ["######", "#.o###", "######"],
            ["######", "#o.o##", "######"],
            ["######", ".#####", "######"],
            ["##.###", "######", "######"],
        ] {
            let (areas, _, filled, size) = run(&rows, 0.1, 0.1);
            let count = rows.concat().matches('#').count() as i64;
            assert_eq!((areas, filled, size), (1, 0, count), "{rows:?}");
        }
        let island = ["#####", "#...#", "#.#.#", "#...#", "#####"];
        assert_eq!(run(&island, 0.1, 0.1), (1, 1, 0, 16));
        // A slanted gap between two areas must not join them.
        let slit = [".#####", "#.####", "##.###", "###.##", "####.#", "#####."];
        assert_eq!(run(&slit, 0.1, 0.1), (2, 0, 0, 30));
        // A hole in an ignored area is not reported.
        let small = ["###...", "#.#...", "###..."];
        assert_eq!(run(&small, 0.2, 0.1), (0, 0, 0, 0));
    }

    /// Check a result without the code that produced it: distance both ways,
    /// crossings by solving for the meeting point, and sides by ray casting.
    fn verify(exact: &Traced, simple: &Traced, options: Options) {
        let scaled = |p: Corner| [0, 1].map(|k| f64::from(p[k]) * options.scale[k]);
        let distance = |p: [f64; 2], ring: &[Corner]| {
            (0..ring.len())
                .map(|i| {
                    let (a, b) = (scaled(ring[i]), scaled(ring[(i + 1) % ring.len()]));
                    let d = [b[0] - a[0], b[1] - a[1]];
                    let along = (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1];
                    let t = (along / (d[0] * d[0] + d[1] * d[1])).clamp(0., 1.);
                    (p[0] - a[0] - t * d[0]).hypot(p[1] - a[1] - t * d[1])
                })
                .fold(f64::INFINITY, f64::min)
        };
        let all =
            |t: &Traced| -> Vec<Vec<Corner>> { t.areas.iter().flat_map(rings).cloned().collect() };
        let (before, after) = (all(exact), all(simple));
        assert_eq!(
            exact
                .areas
                .iter()
                .map(|a| a.holes.len())
                .collect::<Vec<_>>(),
            simple
                .areas
                .iter()
                .map(|a| a.holes.len())
                .collect::<Vec<_>>()
        );
        let most = options.tolerance_mm * (1. + 1e-9);
        for (from, to) in before.iter().zip(&after).chain(after.iter().zip(&before)) {
            for (i, &a) in from.iter().enumerate() {
                let (a, b) = (scaled(a), scaled(from[(i + 1) % from.len()]));
                for step in 0..8 {
                    let t = f64::from(step) / 8.;
                    let p = [0, 1].map(|k| a[k] + t * (b[k] - a[k]));
                    assert!(distance(p, to) <= most, "{p:?} moved too far");
                }
            }
        }
        let sides: Vec<[[i64; 2]; 2]> = after
            .iter()
            .flat_map(|r| {
                (0..r.len()).map(|i| [r[i], r[(i + 1) % r.len()]].map(|p| p.map(i64::from)))
            })
            .collect();
        for (i, [a, b]) in sides.iter().enumerate() {
            assert_ne!(a, b);
            for [c, d] in &sides[..i] {
                let (r, s) = ([b[0] - a[0], b[1] - a[1]], [d[0] - c[0], d[1] - c[1]]);
                let q = [c[0] - a[0], c[1] - a[1]];
                let det = r[0] * s[1] - r[1] * s[0];
                let (t, u) = (q[0] * s[1] - q[1] * s[0], q[0] * r[1] - q[1] * r[0]);
                let common = a == c || a == d || b == c || b == d;
                if det != 0 {
                    let (t, u) = (t * det.signum(), u * det.signum());
                    let range = 0..=det.abs();
                    let meet = range.contains(&t) && range.contains(&u);
                    assert!(!meet || common, "{a:?} {b:?} crosses {c:?} {d:?}");
                } else if t == 0 && u == 0 {
                    // On one line: only a common end may touch.
                    let along = |p: &[i64; 2]| (p[0] - a[0]) * r[0] + (p[1] - a[1]) * r[1];
                    let (low, high) = (along(c).min(along(d)), along(c).max(along(d)));
                    assert!(high <= 0 || low >= along(b), "overlap");
                    assert!(common || high < 0 || low > along(b), "contact");
                }
            }
        }
        // Every ring keeps its direction and its side of every other ring.
        // Just off a middle, because rings may share corners.
        for (i, ring) in after.iter().enumerate() {
            let direction = |r: &[Corner]| doubled_area(r.iter().copied()).signum();
            assert_eq!(direction(ring), direction(&before[i]));
            let middle = |r: &[Corner]| {
                [0, 1].map(|k| f64::midpoint(f64::from(r[0][k]), f64::from(r[1][k])))
            };
            let common: Vec<_> = ring
                .iter()
                .filter(|&p| after.iter().filter(|r| r.contains(p)).count() == 1)
                .collect();
            for (j, other) in after.iter().enumerate() {
                if i == j {
                    continue;
                }
                let (new, old) = match common.first() {
                    Some(p) => {
                        let [x, y] = p.map(f64::from);
                        (inside(other, x, y), inside(&before[j], x, y))
                    }
                    None => {
                        let ([x, y], [u, v]) = (middle(ring), middle(&before[i]));
                        (inside(other, x, y), inside(&before[j], u, v))
                    }
                };
                assert_eq!(new, old, "ring {i} changed sides of ring {j}");
            }
        }
    }

    #[test]
    fn simplification_keeps_tolerance_and_topology_on_random_shapes() {
        let mut seed = 77;
        let (mut repaired, mut saved) = (0, 0);
        for n in 0..1500 {
            let (w, h) = (12 + n % 31, 12 + n % 19);
            let labels = blobs(&mut seed, w, h);
            let scale = [[1., 1.], [0.5, 0.5], [0.3, 0.9]][n % 3];
            for tolerance in [0.3, 0.75, 1.5, 4., 100.] {
                let exact = Options { scale, ..EXACT };
                let options = Options {
                    tolerance_mm: tolerance * scale[0],
                    ..exact
                };
                let before = trace(&labels, w, 1, exact).unwrap();
                let after = trace(&labels, w, 1, options).unwrap();
                verify(&before, &after, options);
                assert_eq!(trace(&labels, w, 1, options).unwrap(), after);
                repaired += after.repaired;
                let count =
                    |t: &Traced| -> usize { t.areas.iter().flat_map(rings).map(Vec::len).sum() };
                saved += count(&before) - count(&after);
            }
        }
        // The cases must really need repair and really simplify.
        assert!(repaired > 1000 && saved > 50_000, "{repaired} {saved}");
    }

    #[test]
    fn a_hole_never_leaves_through_a_smoothed_bump() {
        // A bump of 3 pixels that holds a hole. Nothing crosses without it.
        let labels: Vec<u8> = (0..40 * 20)
            .map(|i| {
                let (x, y) = (i % 40, i / 40);
                u8::from(y >= 5 || ((18..21).contains(&x) && y >= 2 && (x, y) != (19, 3)))
            })
            .collect();
        let options = Options {
            tolerance_mm: 5.,
            ..EXACT
        };
        let exact = trace(&labels, 40, 1, EXACT).unwrap();
        let simple = trace(&labels, 40, 1, options).unwrap();
        assert!(simple.repaired > 0);
        verify(&exact, &simple, options);
        // Without the hole, the same tolerance removes the bump.
        let mut plain = labels;
        plain[3 * 40 + 19] = 1;
        let simple = trace(&plain, 40, 1, options).unwrap();
        assert_eq!((simple.areas[0].exterior.len(), simple.repaired), (4, 0));
    }

    #[test]
    fn a_slope_becomes_one_straight_side() {
        // Without simplification a 45 degree side has two corners per pixel.
        let labels: Vec<u8> = (0..100 * 100)
            .map(|i| u8::from(i % 100 <= i / 100))
            .collect();
        let run = |tolerance_mm| {
            let options = Options {
                tolerance_mm,
                ..EXACT
            };
            trace(&labels, 100, 1, options).unwrap().areas[0]
                .exterior
                .len()
        };
        assert_eq!(run(0.), 202);
        assert!(run(0.75) <= 5);
    }

    #[test]
    fn empty_full_and_noisy_planes_end_cleanly() {
        let full = vec![3; 50 * 40];
        let traced = trace(&full, 50, 3, EXACT).unwrap();
        assert_eq!(traced.areas.len(), 1);
        assert_eq!(
            traced.areas[0].exterior,
            [[50, 0], [50, 40], [0, 40], [0, 0]]
        );
        for label in [0, TRANSPARENT] {
            let labels = vec![label; 9];
            assert_eq!(trace(&labels, 3, 1, EXACT).unwrap(), Traced::default());
        }
        let mut seed = 9;
        let noisy: Vec<u8> = (0..1000 * 1000)
            .map(|_| noise(&mut seed, 2) as u8)
            .collect();
        assert_eq!(trace(&noisy, 1000, 1, EXACT), Err(TOO_MANY_AREAS));
        let options = Options {
            min_area_mm2: 1000.,
            ..EXACT
        };
        let traced = trace(&noisy, 1000, 1, options);
        assert!(traced.is_ok_and(|t| t.ignored > 20_000));
        // One area with a hole in every fourth pixel has too many points.
        let sieve: Vec<u8> = (0..1000 * 1000)
            .map(|i| u8::from(i % 2 == 0 || i / 1000 % 2 == 0))
            .collect();
        assert_eq!(trace(&sieve, 1000, 1, EXACT), Err(TOO_MANY_POINTS));
        for options in [
            Options {
                min_area_mm2: -1.,
                ..EXACT
            },
            Options {
                min_area_mm2: f64::NAN,
                ..EXACT
            },
            Options {
                tolerance_mm: -0.1,
                ..EXACT
            },
            Options {
                tolerance_mm: f64::INFINITY,
                ..EXACT
            },
            Options {
                scale: [0., 1.],
                ..EXACT
            },
            Options {
                scale: [1., f64::NAN],
                ..EXACT
            },
        ] {
            assert!(trace(&full, 50, 3, options).is_err());
        }
        assert!(trace(&full, 50, TRANSPARENT, EXACT).is_err());
        assert!(trace(&full, 51, 3, EXACT).is_err());
        assert!(trace(&full, 0, 3, EXACT).is_err());
    }

    #[test]
    fn hopeless_or_endless_work_is_refused_early() {
        // Below a staircase, 700,000 holes that the tolerance would reach.
        let side = 2896;
        let labels: Vec<u8> = (0..side * side)
            .map(|i| {
                let (x, y) = (i % side, i / side);
                let hole = x % 2 == 1 && y % 3 == 0 && y >= x + 4;
                u8::from(x <= y && !hole)
            })
            .collect();
        let options = Options {
            min_area_mm2: 0.,
            tolerance_mm: 10.,
            scale: [100. / side as f64; 2],
        };
        let result = trace(&labels, side, 1, options);
        assert_eq!(result.unwrap_err(), TOO_MANY_POINTS);

        // A comb over 995 holes needs 831,050 steps. Leaving out either the
        // pairs of sections or the holes near the comb brings that below 600,000.
        let (width, height) = (400, 24);
        let labels: Vec<u8> = (0..width * height)
            .map(|i| {
                let (x, y) = (i % width, i / width);
                let hole = x % 2 == 1 && y % 4 == 3 && y < 23;
                u8::from(!(hole || y == 0 && x % 2 == 1))
            })
            .collect();
        let source = boundaries(&areas(&labels, width, 1).0, width, |_| true).unwrap();
        assert_eq!(source.rings.len(), 996);
        let run = |budget| simplify(&source, width, height, 30., [1., 1.], budget);
        assert!(run(MAX_WORK).is_ok());
        assert_eq!(run(600_000).unwrap_err(), TOO_DETAILED);
    }

    #[test]
    fn sections_that_only_touch_are_conflicts_unless_they_share_an_end() {
        for (other, expected) in [
            ([[0, 4], [4, 0]], true),
            ([[2, 2], [5, 2]], true),
            ([[4, 4], [8, 4]], false),
            ([[4, 4], [8, 8]], false),
            ([[4, 4], [2, 2]], true),
            ([[8, 8], [4, 4]], false),
            ([[4, 4], [0, 0]], true),
            ([[5, 5], [8, 8]], false),
            ([[1, 1], [3, 3]], true),
            ([[1, 0], [5, 4]], false),
        ] {
            let [c, d] = other;
            for (a, b) in [([0, 0], [4, 4]), ([4, 4], [0, 0])] {
                assert_eq!(conflict([a, b], [c, d]), expected, "{other:?}");
                assert_eq!(conflict([d, c], [a, b]), expected, "{other:?}");
            }
        }
    }

    #[test]
    fn a_ring_may_not_turn_inside_out() {
        // A thin U. The three kept corners run the other way, without crossing.
        let (labels, width) = plane(&["#...#", "#...#", "#...#", "#####"]);
        let (plane, _) = areas(&labels, width, 1);
        let source = boundaries(&plane, width, |_| true).unwrap();
        let kept = [[1, 0], [4, 3], [4, 0]];
        let simplifier = Simplifier {
            source: &source,
            keep: source
                .vertices
                .iter()
                .map(|v| kept.contains(&v.at))
                .collect(),
            scale: [1.; 2],
            limit: 100.,
            budget: MAX_WORK.into(),
            columns: 1,
            cells: 1,
        };
        let mut sections = Vec::new();
        simplifier.sections(0, &mut sections);
        assert_eq!(sections.len(), 3);
        assert!(simplifier.check(&sections, &[]).unwrap().contains(&true));
    }

    #[test]
    fn neighbors_of_a_corner_keep_their_order() {
        let rays = [[6, 5], [5, 6], [4, 5], [5, 4]];
        assert_eq!(turn_order([5, 5], rays), [0, 1, 2, 3]);
        let moved = [[9, 6], [6, 9], [1, 4], [4, 1]];
        assert_eq!(turn_order([5, 5], moved), [0, 1, 2, 3]);
        let swapped = [[6, 9], [9, 6], [1, 4], [4, 1]];
        assert_ne!(turn_order([5, 5], swapped), [0, 1, 2, 3]);
    }

    // cargo test trace_at_the_pixel_limit -- --ignored --nocapture
    #[test]
    #[ignore = "timing only"]
    fn trace_at_the_pixel_limit() {
        let (w, h) = (2048_usize, 4096_usize);
        let mut seed = 41;
        let mut draw = |f: &mut dyn FnMut(usize, usize, &mut u32) -> bool| -> Vec<u8> {
            (0..w * h)
                .map(|i| match f(i % w, i / w, &mut seed) {
                    true => 1,
                    // See-through, so that tiny holes are looked for as well.
                    false => TRANSPARENT,
                })
                .collect()
        };
        let disc = |x: usize, y: usize| x.abs_diff(1024).pow(2) + y.abs_diff(2048).pow(2);
        let planes = [
            ("full", draw(&mut |_, _, _| true)),
            ("disc", draw(&mut |x, y, _| disc(x, y) < 1_000_000)),
            (
                "disc with 2% specks",
                draw(&mut |x, y, s| (disc(x, y) < 1_000_000) ^ (noise(s, 50) == 0)),
            ),
            (
                "one winding boundary",
                draw(&mut |x, y, _| y % 4 < 2 || (y % 8 < 4 && x < 2) || (y % 8 >= 4 && x > 2045)),
            ),
            (
                "comb",
                draw(&mut |x, y, s| y < 8 || (x % 8 < 4 && y < 2000 + noise(s, 9) as usize)),
            ),
            ("tiles", draw(&mut |x, y, _| x % 32 < 24 && y % 32 < 24)),
            ("noise", draw(&mut |_, _, s| noise(s, 2) == 0)),
            ("sparse noise", draw(&mut |_, _, s| noise(s, 20) != 0)),
            ("pinholes", draw(&mut |x, y, _| x % 2 == 0 || y % 2 == 0)),
            ("checkerboard", draw(&mut |x, y, _| (x + y) % 2 == 0)),
        ];
        // 100 mm wide. The last row asks for the largest result.
        let scale = [100. / w as f64; 2];
        for (name, labels) in planes {
            for (min_area_mm2, tolerance_mm) in [(0.5, 0.1), (0.5, 1.), (0., 0.1), (0., 0.)] {
                let options = Options {
                    min_area_mm2,
                    tolerance_mm,
                    scale,
                };
                #[cfg(target_os = "linux")]
                let before = memory::reset();
                let start = std::time::Instant::now();
                let result = trace(&labels, w, 1, options);
                let time = start.elapsed();
                let summary = result.map(|t| {
                    let points: usize = t.areas.iter().flat_map(rings).map(Vec::len).sum();
                    (t.areas.len(), points, t.ignored, t.repaired, t.filled)
                });
                #[cfg(target_os = "linux")]
                print!("{} MiB more, ", memory::peak() - before);
                println!("{name} {min_area_mm2} {tolerance_mm}: {time:?}, {summary:?}");
            }
        }
    }

    #[cfg(target_os = "linux")]
    mod memory {
        fn read(key: &str) -> u64 {
            let status = std::fs::read_to_string("/proc/self/status").unwrap();
            let line = status.lines().find(|l| l.starts_with(key)).unwrap();
            let kib: u64 = line.split_whitespace().nth(1).unwrap().parse().unwrap();
            kib / 1024
        }
        /// Forget the earlier peak and return the memory in use.
        pub fn reset() -> u64 {
            std::fs::write("/proc/self/clear_refs", "5").unwrap();
            read("VmRSS")
        }
        pub fn peak() -> u64 {
            read("VmHWM")
        }
    }
}
