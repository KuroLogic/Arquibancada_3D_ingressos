// Static world-space AABB broad phase. Exact triangle intersections and
// material visibility are still resolved by Three.js.
#![no_std]
use core::ptr::addr_of_mut;

const MAX: usize = 2048;
static mut BOUNDS: [f64; MAX * 6] = [0.0; MAX * 6];
static mut RESULTS: [f64; MAX * 2] = [0.0; MAX * 2];

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

#[no_mangle]
pub extern "C" fn capacity() -> u32 { MAX as u32 }

#[no_mangle]
pub extern "C" fn bounds_ptr() -> *mut f64 { addr_of_mut!(BOUNDS).cast() }

#[no_mangle]
pub extern "C" fn results_ptr() -> *mut f64 { addr_of_mut!(RESULTS).cast() }

// Pad the boxes conservatively to preserve edge intersections.
#[inline]
fn entry(bounds: *const f64, origin: [f64; 3], direction: [f64; 3]) -> f64 {
    let mut near = 0.0_f64;
    let mut far = f64::INFINITY;
    for axis in 0..3 {
        let low = unsafe { *bounds.add(axis) } - 1e-6;
        let high = unsafe { *bounds.add(axis + 3) } + 1e-6;
        let o = origin[axis];
        let d = direction[axis];
        if d == 0.0 {
            if o < low || o > high { return f64::INFINITY; }
            continue;
        }
        let a = (low - o) / d;
        let b = (high - o) / d;
        near = near.max(a.min(b));
        far = far.min(a.max(b));
        if near > far { return f64::INFINITY; }
    }
    near
}

// Output (mesh index, near distance) pairs sorted front-to-back.
#[no_mangle]
pub extern "C" fn ray_candidates(
    count: u32, ox: f64, oy: f64, oz: f64, dx: f64, dy: f64, dz: f64,
) -> u32 {
    let count = count as usize;
    if count > MAX { return 0; }
    let origin = [ox, oy, oz];
    let direction = [dx, dy, dz];
    let bounds = bounds_ptr();
    let results = results_ptr();
    let mut hits = 0;
    for index in 0..count {
        let distance = entry(unsafe { bounds.add(index * 6) }, origin, direction);
        if !distance.is_finite() { continue; }
        let mut at = hits;
        unsafe {
            while at > 0 && *results.add((at - 1) * 2 + 1) > distance {
                *results.add(at * 2) = *results.add((at - 1) * 2);
                *results.add(at * 2 + 1) = *results.add((at - 1) * 2 + 1);
                at -= 1;
            }
            *results.add(at * 2) = index as f64;
            *results.add(at * 2 + 1) = distance;
        }
        hits += 1;
    }
    hits as u32
}
