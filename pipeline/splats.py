"""Gaussian splat PLY files in numpy: read the standard 3DGS layout and PlayCanvas' compressed layout, write the standard one.

A splat set is a dict of arrays:
    means (N,3)  quats (N,4) as w,x,y,z  scales (N,3) log  opacities (N,) logit  sh0 (N,3)  shN (N,K,3)
The colour a splat shows (degree 0) is 0.5 + SH_C0 * sh0, the convention of 3DGS and gsplat.
"""
import numpy as np

SH_C0 = 0.28209479177387814

_PLY_TYPES = {"float": "f4", "float32": "f4", "uint": "u4", "uint32": "u4", "uchar": "u1", "uint8": "u1",
              "int": "i4", "int32": "i4", "double": "f8", "short": "i2", "ushort": "u2"}


def sh0_to_rgb(sh0):
    return 0.5 + SH_C0 * sh0


def rgb_to_sh0(rgb):
    return (rgb - 0.5) / SH_C0


def _read_header(f):
    """Return the elements as [(name, count, numpy dtype)] and leave f at the start of the binary body."""
    if f.readline().strip() != b"ply":
        raise ValueError("not a PLY file")
    elements = []
    while True:
        line = f.readline()
        if not line:
            raise ValueError("PLY header has no end_header")
        words = line.decode("ascii").split()
        if not words or words[0] == "comment":
            continue
        if words[0] == "format" and words[1] != "binary_little_endian":
            raise ValueError("only binary_little_endian PLY is supported")
        if words[0] == "element":
            elements.append((words[1], int(words[2]), []))
        elif words[0] == "property":
            if words[1] == "list":
                raise ValueError("PLY list properties are not supported")
            elements[-1][2].append((words[2], "<" + _PLY_TYPES[words[1]]))
        elif words[0] == "end_header":
            return [(name, count, np.dtype(props)) for name, count, props in elements]


def read_ply(path):
    with open(path, "rb") as f:
        elements = _read_header(f)
        data = {name: np.fromfile(f, dtype=dtype, count=count) for name, count, dtype in elements}
    if "chunk" in data:
        return _decode_compressed(data["chunk"], data["vertex"], data.get("sh"))
    v = data["vertex"]
    names = v.dtype.names
    rest = sorted((n for n in names if n.startswith("f_rest_")), key=lambda n: int(n[7:]))
    shN = np.stack([v[n] for n in rest], 1) if rest else np.zeros((len(v), 0), np.float32)
    # 3DGS stores the higher bands channel-major: all red coefficients, then green, then blue.
    shN = shN.reshape(len(v), 3, -1).transpose(0, 2, 1)
    return {
        "means": np.stack([v["x"], v["y"], v["z"]], 1).astype(np.float32),
        "quats": np.stack([v[f"rot_{i}"] for i in range(4)], 1).astype(np.float32),
        "scales": np.stack([v[f"scale_{i}"] for i in range(3)], 1).astype(np.float32),
        "opacities": v["opacity"].astype(np.float32),
        "sh0": np.stack([v[f"f_dc_{i}"] for i in range(3)], 1).astype(np.float32),
        "shN": np.ascontiguousarray(shN, dtype=np.float32),
    }


def _unorm(v, bits):
    return (v & ((1 << bits) - 1)).astype(np.float32) / ((1 << bits) - 1)


def _lerp_chunk(chunk, prefix, names, u, idx):
    lo = np.stack([chunk[f"min_{prefix}{n}"] for n in names], 1)[idx]
    hi = np.stack([chunk[f"max_{prefix}{n}"] for n in names], 1)[idx]
    return lo + u * (hi - lo)


def _decode_compressed(chunk, vertex, sh):
    """PlayCanvas compressed PLY: 256 splats per chunk, each quantised inside its chunk's bounds."""
    n = len(vertex)
    idx = np.arange(n) // 256

    def u111011(v):
        return np.stack([_unorm(v >> 21, 11), _unorm(v >> 11, 10), _unorm(v, 11)], 1)

    means = _lerp_chunk(chunk, "", "xyz", u111011(vertex["packed_position"]), idx)
    scales = _lerp_chunk(chunk, "scale_", "xyz", u111011(vertex["packed_scale"]), idx)

    # Rotation: the largest component's index in 2 bits, the other three in 10 bits each (smallest-three).
    r = vertex["packed_rotation"]
    abc = np.stack([(_unorm(r >> s, 10) - 0.5) * np.sqrt(2.0) for s in (20, 10, 0)], 1)
    largest = (r >> 30).astype(np.int64)
    m = np.sqrt(np.clip(1.0 - (abc ** 2).sum(1), 0.0, 1.0))
    quats = np.empty((n, 4), np.float32)
    for k in range(4):
        sel = largest == k
        others = [i for i in range(4) if i != k]
        quats[sel, k] = m[sel]
        quats[np.ix_(sel, others)] = abc[sel]

    c = vertex["packed_color"]
    rgba = np.stack([_unorm(c >> s, 8) for s in (24, 16, 8, 0)], 1)
    if "min_r" in chunk.dtype.names:
        rgb = _lerp_chunk(chunk, "", "rgb", rgba[:, :3], idx)
    else:
        rgb = rgba[:, :3]
    alpha = np.clip(rgba[:, 3], 1e-6, 1 - 1e-6)
    out = {
        "means": means.astype(np.float32),
        "quats": quats,
        "scales": scales.astype(np.float32),
        "opacities": (-np.log(1.0 / alpha - 1.0)).astype(np.float32),
        "sh0": rgb_to_sh0(rgb).astype(np.float32),
        "shN": np.zeros((n, 0, 3), np.float32),
    }
    if sh is not None:  # higher bands stored as bytes in [-4, 4)
        coeffs = np.stack([sh[name] for name in sh.dtype.names], 1).astype(np.float32)
        coeffs = (coeffs / 256.0 - 0.5) * 8.0
        out["shN"] = coeffs.reshape(n, 3, -1).transpose(0, 2, 1).astype(np.float32)
    return out


def write_ply(path, s):
    """Write the standard 3DGS layout (what gsplat's trainer and every viewer read)."""
    n = len(s["means"])
    shN = s["shN"].reshape(n, -1, 3).transpose(0, 2, 1).reshape(n, -1)  # back to channel-major
    cols = ([("x", s["means"][:, 0]), ("y", s["means"][:, 1]), ("z", s["means"][:, 2])]
            + [(f"f_dc_{i}", s["sh0"][:, i]) for i in range(3)]
            + [(f"f_rest_{i}", shN[:, i]) for i in range(shN.shape[1])]
            + [("opacity", s["opacities"])]
            + [(f"scale_{i}", s["scales"][:, i]) for i in range(3)]
            + [(f"rot_{i}", s["quats"][:, i]) for i in range(4)])
    body = np.empty(n, dtype=[(name, "<f4") for name, _ in cols])
    for name, values in cols:
        body[name] = values
    header = ["ply", "format binary_little_endian 1.0", f"element vertex {n}"]
    header += [f"property float {name}" for name, _ in cols] + ["end_header"]
    with open(path, "wb") as f:
        f.write(("\n".join(header) + "\n").encode("ascii"))
        body.tofile(f)


def replace_colours(s, sh0):
    """A copy of the splat set with new base colours; geometry and higher bands are shared, not copied."""
    out = dict(s)
    out["sh0"] = np.asarray(sh0, np.float32)
    return out
