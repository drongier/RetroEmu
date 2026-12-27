"""Petit noyau de modélisation 2,5D.

Une pièce moulée ou découpée se décrit par des contours fermés (segments et
arcs) et par des profils qui montent le long de ces contours. Décaler un
contour revient à déplacer chaque point le long de sa normale : les congés
sont donc exacts, et les normales aussi, sans opération booléenne.

À exécuter dans Blender, qui fournit la triangulation contrainte (mathutils).
Unités : millimètres.
"""

import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

TOL = 0.015  # flèche maximale entre un arc et ses cordes


# --- Contours ---------------------------------------------------------------


class Loop:
    """Contour fermé : points p, direction de décalage o, normale sortante n."""

    def __init__(self, p, o, n):
        self.p = np.asarray(p, float)
        self.o = np.asarray(o, float)
        self.n = np.asarray(n, float)

    def __len__(self):
        return len(self.p)

    def off(self, d):
        d = np.asarray(d, float)
        return self.p + self.o * (d[:, None] if d.ndim else d)

    def moved(self, dx=0.0, dy=0.0, ang=0.0):
        c, s = math.cos(ang), math.sin(ang)
        r = np.array([[c, s], [-s, c]])
        return Loop(self.p @ r + (dx, dy), self.o @ r, self.n @ r)

    def subdiv(self, step):
        """Recoupe les segments longs, pour porter l'occlusion ambiante."""
        p, o, n = [], [], []
        k = len(self.p)
        for i in range(k):
            j = (i + 1) % k
            p.append(self.p[i]), o.append(self.o[i]), n.append(self.n[i])
            d = np.linalg.norm(self.p[j] - self.p[i])
            m = int(math.ceil(d / step))
            if m > 1 and np.dot(self.n[i], self.n[j]) > 0.9999:
                for q in range(1, m):
                    t = q / m
                    p.append(self.p[i] * (1 - t) + self.p[j] * t)
                    o.append(self.o[i]), n.append(self.n[i])
        return Loop(p, o, n)

    def grown(self, d):
        """Contour décalé, comme nouveau contour de référence."""
        return Loop(self.off(d), self.o, self.n)


def _unit(v):
    return v / np.linalg.norm(v)


def area(pts):
    p = np.asarray(pts, float)
    q = np.roll(p, -1, 0)
    return 0.5 * float(np.sum(p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]))


def rpoly(pts, r=0.0, tol=TOL):
    """Polygone à angles arrondis. r : un rayon, ou un rayon par sommet."""
    pts = [np.array(p, float) for p in pts]
    rad = list(r) if hasattr(r, "__len__") else [r] * len(pts)
    if area(pts) < 0:
        pts.reverse()
        rad.reverse()
    k = len(pts)
    P, O, N = [], [], []
    for i in range(k):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % k]
        u, v = _unit(b - a), _unit(c - b)
        nu, nv = np.array([u[1], -u[0]]), np.array([v[1], -v[0]])
        phi = math.atan2(u[0] * v[1] - u[1] * v[0], float(np.dot(u, v)))
        ri = rad[i]
        if abs(phi) < 1e-6:
            P.append(b), O.append(nu), N.append(nu)
            continue
        if ri <= 1e-6:
            m = (nu + nv) / (1 + float(np.dot(nu, nv)))
            P += [b, b]
            O += [m, m]
            N += [nu, nv]
            continue
        t = ri * math.tan(abs(phi) / 2)
        lim = 0.499 * min(np.linalg.norm(b - a), np.linalg.norm(c - b))
        if t > lim:
            ri *= lim / t
            t = lim
        sg = 1.0 if phi > 0 else -1.0
        cen = b - u * t - nu * ri * sg
        m = max(1, int(math.ceil(abs(phi) / (2 * math.acos(max(-1, 1 - tol / max(ri, tol)))))))
        m = max(m, int(math.ceil(abs(phi) / 0.6)))
        for q in range(m + 1):
            g = phi * q / m
            cg, sgn = math.cos(g), math.sin(g)
            nn = np.array([nu[0] * cg - nu[1] * sgn, nu[0] * sgn + nu[1] * cg])
            P.append(cen + nn * ri * sg), O.append(nn), N.append(nn)
    return Loop(P, O, N)


def rrect(x0, y0, x1, y1, r=0.0, tol=TOL):
    """Rectangle arrondi. r : un rayon, ou (haut-g, haut-d, bas-d, bas-g)."""
    if hasattr(r, "__len__"):
        tl, tr, br, bl = r
        r = [bl, br, tr, tl]
    return rpoly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], r, tol)


def circle(cx, cy, r, tol=TOL, k=None):
    k = k or max(8, int(math.ceil(math.pi / math.acos(1 - min(tol / r, 0.5)))))
    a = np.arange(k) * 2 * math.pi / k
    n = np.stack([np.cos(a), np.sin(a)], 1)
    return Loop(n * r + (cx, cy), n, n)


def stadium(cx, cy, half, r, ang=0.0, tol=TOL):
    """Pilule : segment de demi-longueur `half`, rayon r, orientée de `ang`."""
    k = max(4, int(math.ceil(math.pi / (2 * math.acos(1 - min(tol / r, 0.5))))))
    P, N = [], []
    for side, a0 in ((1, -math.pi / 2), (-1, math.pi / 2)):
        for q in range(k + 1):
            a = a0 + math.pi * q / k
            n = np.array([math.cos(a), math.sin(a)])
            P.append(n * r + (side * half, 0)), N.append(n)
    return Loop(P, N, N).moved(cx, cy, ang)


# --- Maillage ----------------------------------------------------------------


def _dedupe(p):
    keep = [0]
    for i in range(1, len(p)):
        if np.linalg.norm(p[i] - p[keep[-1]]) > 1e-5:
            keep.append(i)
    if len(keep) > 1 and np.linalg.norm(p[keep[-1]] - p[keep[0]]) < 1e-5:
        keep.pop()
    return p[keep]


def inside(pts, poly):
    """Test pair-impair vectorisé."""
    x, y = pts[:, 0:1], pts[:, 1:2]
    a, b = poly, np.roll(poly, -1, 0)
    ay, by = a[:, 1][None], b[:, 1][None]
    ax, bx = a[:, 0][None], b[:, 0][None]
    cond = (ay > y) != (by > y)
    with np.errstate(divide="ignore", invalid="ignore"):
        xi = ax + (y - ay) * (bx - ax) / (by - ay)
    return (np.sum(cond & (x < xi), 1) % 2) == 1


def seg_dist(pts, poly):
    """Distance des points au contour."""
    a, b = poly[None], np.roll(poly, -1, 0)[None]
    p = pts[:, None]
    ab = b - a
    t = np.clip(np.sum((p - a) * ab, 2) / np.maximum(np.sum(ab * ab, 2), 1e-12), 0, 1)
    d = np.linalg.norm(p - (a + ab * t[..., None]), axis=2)
    return d.min(1)


class Mesh:
    def __init__(self):
        self.V, self.N, self.M, self.K, self.T = [], [], [], [], []
        self.count = 0

    # -- assemblage

    def push(self, v, n, t, mat, pid=0):
        v = np.asarray(v, float).reshape(-1, 3)
        n = np.broadcast_to(np.asarray(n, float), v.shape)
        t = np.asarray(t, int).reshape(-1, 3)
        m = np.broadcast_to(np.asarray(mat, int), (len(v),))
        self.V.append(v), self.N.append(n), self.M.append(m)
        self.K.append(np.full(len(v), pid, int))
        self.T.append(t + self.count)
        self.count += len(v)
        return self

    def add(self, other, pid=None, mat=None):
        if not other.count:
            return self
        o = other.arrays()
        self.V.append(o["v"]), self.N.append(o["n"])
        self.M.append(np.full(len(o["v"]), mat, int) if mat is not None else o["m"])
        self.K.append(np.full(len(o["v"]), pid, int) if pid is not None else o["k"])
        self.T.append(o["t"] + self.count)
        self.count += len(o["v"])
        return self

    def arrays(self):
        if not self.count:
            z = np.zeros
            return dict(v=z((0, 3)), n=z((0, 3)), m=z(0, int), k=z(0, int), t=z((0, 3), int))
        return dict(
            v=np.concatenate(self.V), n=np.concatenate(self.N), m=np.concatenate(self.M),
            k=np.concatenate(self.K), t=np.concatenate(self.T),
        )

    def xf(self, rot=None, move=(0, 0, 0), scale=1.0):
        r = np.eye(3) if rot is None else np.asarray(rot, float)
        self.V = [v @ r.T * scale + np.asarray(move, float) for v in self.V]
        self.N = [n @ r.T for n in self.N]
        return self

    def copy(self):
        return Mesh().add(self)

    # -- surfaces

    def rings(self, P, N, mat, pid=0, closed=True):
        """Bande entre anneaux successifs. P, N : (j, i, 3)."""
        P, N = np.asarray(P, float), np.asarray(N, float)
        J, I = P.shape[:2]
        idx = np.arange(J * I).reshape(J, I)
        a = idx[:-1]
        b = idx[1:]
        if closed:
            a2, b2 = np.roll(a, -1, 1), np.roll(b, -1, 1)
        else:
            a, a2, b, b2 = a[:, :-1], a[:, 1:], b[:, :-1], b[:, 1:]
        t = np.concatenate([
            np.stack([a, a2, b2], -1).reshape(-1, 3), np.stack([a, b2, b], -1).reshape(-1, 3)
        ])
        return self.push(P.reshape(-1, 3), N.reshape(-1, 3), t, mat, pid)

    def sweep(self, loop, prof, mat, pid=0):
        """Profil [(d, z, nd, nz)] le long d'un contour ; valeurs scalaires ou par point."""
        P, N = [], []
        k = len(loop)
        for d, z, nd, nz in prof:
            xy = loop.off(d)
            P.append(np.concatenate([xy, np.broadcast_to(np.asarray(z, float), (k,))[:, None]], 1))
            nd = np.broadcast_to(np.asarray(nd, float), (k,))[:, None]
            nz = np.broadcast_to(np.asarray(nz, float), (k,))[:, None]
            N.append(np.concatenate([loop.n * nd, nz], 1))
        return self.rings(P, N, mat, pid)

    def cap(self, z, nz, outer, holes=(), mat=0, pid=0, grid=None, guards=(), zfun=None, extra=None):
        """Surface plane bornée par un contour, percée de trous."""
        outer = _dedupe(np.asarray(outer, float))
        holes = [_dedupe(np.asarray(h, float)) for h in holes]
        pts, edges = [], []
        base = 0
        for lp in [outer] + holes:
            k = len(lp)
            pts.append(lp)
            edges += [(base + i, base + (i + 1) % k) for i in range(k)]
            base += k
        free = []
        if grid:
            lo, hi = outer.min(0), outer.max(0)
            ys = np.arange(lo[1] + grid / 2, hi[1], grid * 0.866)
            for r, y in enumerate(ys):
                xs = np.arange(lo[0] + (grid / 2 if r % 2 else grid * 0.25), hi[0], grid)
                free.append(np.stack([xs, np.full_like(xs, y)], 1))
        for g in guards:
            free.append(np.asarray(g, float))
        if extra is not None:
            free.append(np.asarray(extra, float))
        if free:
            f = np.concatenate(free)
            ok = inside(f, outer)
            for h in holes:
                ok &= ~inside(f, h)
            f = f[ok]
            for lp in [outer] + holes:
                if len(f):
                    f = f[seg_dist(f, lp) > (0.3 * grid if grid else 0.05)]
            pts.append(f)
        allp = np.concatenate(pts)
        res = delaunay_2d_cdt([Vector((float(x), float(y))) for x, y in allp], edges, [], 0, 1e-6)
        rp = np.array([(v.x, v.y) for v in res[0]], float)
        tri = np.array([list(f) for f in res[2]], int)
        cen = rp[tri].mean(1)
        ok = inside(cen, outer)
        for h in holes:
            ok &= ~inside(cen, h)
        tri = tri[ok]
        zz = np.full(len(rp), float(z))
        nn = np.tile([0.0, 0.0, float(nz)], (len(rp), 1))
        if zfun is not None:
            zz, nn = zfun(rp, zz, nn)
        return self.push(np.concatenate([rp, zz[:, None]], 1), nn, tri, mat, pid)

    def revolve(self, prof, mat, pid=0, center=(0, 0), k=None, tol=TOL, crease=35, mats=None):
        """Révolution autour de z d'un profil [(r, z)]."""
        prof = np.asarray(prof, float)
        rmax = prof[:, 0].max()
        k = k or max(10, int(math.ceil(math.pi / math.acos(1 - min(tol / rmax, 0.3)))))
        a = np.arange(k) * 2 * math.pi / k
        cs = np.stack([np.cos(a), np.sin(a)], 1)
        seg = np.diff(prof, axis=0)
        sn = np.stack([seg[:, 1], -seg[:, 0]], 1)
        sn /= np.maximum(np.linalg.norm(sn, axis=1, keepdims=True), 1e-9)
        lim = math.cos(math.radians(crease))
        for i in range(len(seg)):
            n0 = sn[i] + sn[i - 1] if i > 0 and np.dot(sn[i], sn[i - 1]) > lim else sn[i]
            n1 = sn[i] + sn[i + 1] if i + 1 < len(seg) and np.dot(sn[i], sn[i + 1]) > lim else sn[i]
            P, N = [], []
            for (r, z), nn in ((prof[i], _unit(n0)), (prof[i + 1], _unit(n1))):
                P.append(np.concatenate([cs * r + center, np.full((k, 1), z)], 1))
                N.append(np.concatenate([cs * nn[0], np.full((k, 1), nn[1])], 1))
            self.rings(P, N, mats[i] if mats else mat, pid)
        return self


# --- Profils de congé --------------------------------------------------------


def fillet(r, z, side=1, up=1, k=None):
    """Congé convexe entre une paroi et une face plane d'altitude z.

    side = 1 : paroi extérieure, -1 : paroi d'un trou. up = 1 : face tournée
    vers +z. r peut varier le long du contour. Va de la paroi vers la face.
    """
    rm = float(np.max(r))
    k = k or max(2, min(8, int(math.ceil((math.pi / 2) / (2 * math.acos(1 - min(0.02 / max(rm, 0.02), 0.5)))))))
    out = []
    for q in range(k + 1):
        t = math.pi / 2 * q / k
        r_ = np.asarray(r, float)
        out.append((-side * r_ * (1 - math.cos(t)), z - up * r_ * (1 - math.sin(t)),
                    side * math.cos(t), up * math.sin(t)))
    return out


def slope(d0, d1, z0, z1, side=-1, k=8):
    """Raccord en S entre deux niveaux (bord adouci d'un creux)."""
    out = []
    for q in range(k + 1):
        t = q / k
        s = t * t * (3 - 2 * t)
        ds = 6 * t * (1 - t)
        d = d0 + (d1 - d0) * t
        z = z0 + (z1 - z0) * s
        dz = (z1 - z0) * ds
        dd = d1 - d0
        nd, nz = -dz, dd
        if nz < 0:
            nd, nz = -nd, -nz
        L = math.hypot(nd, nz)
        out.append((d, z, nd / L, nz / L))
    return out


# --- Volumes courants --------------------------------------------------------


def prism(loop, z0, z1, mat, ft=0.0, fb=0.0, pid=0, top=True, bottom=True, grid=None, kf=None):
    """Extrusion d'un contour, avec congés en haut (ft) et en bas (fb)."""
    m = Mesh()
    prof = []
    if fb > 0:
        prof += fillet(fb, z0, 1, -1, kf)[::-1]
    else:
        prof.append((0, z0, 1, 0))
    if ft > 0:
        prof += fillet(ft, z1, 1, 1, kf)
    else:
        prof.append((0, z1, 1, 0))
    m.sweep(loop, prof, mat, pid)
    if top:
        m.cap(z1, 1, loop.off(-ft), mat=mat, pid=pid, grid=grid)
    if bottom:
        m.cap(z0, -1, loop.off(-fb), mat=mat, pid=pid, grid=grid)
    return m


def box(x0, y0, z0, x1, y1, z1, mat, r=0.0, f=0.0, pid=0, bottom=True, grid=None):
    return prism(rrect(x0, y0, x1, y1, r), z0, z1, mat, f, 0, pid, True, bottom, grid, kf=2 if f and f < 0.5 else None)


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def tube(path, r, mat, pid=0, k=8, ends=True):
    """Fil de section ronde le long d'une ligne brisée 3D."""
    p = np.asarray(path, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    ref = np.array([0, 0, 1.0]) if abs(t[0][2]) < 0.9 else np.array([1.0, 0, 0])
    u = _unit(np.cross(t[0], ref))
    a = np.arange(k) * 2 * math.pi / k
    P, N = [], []
    for i in range(len(p)):
        u = _unit(u - t[i] * np.dot(u, t[i]))
        v = np.cross(t[i], u)
        n = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
        P.append(p[i] + n * r), N.append(n)
    m = Mesh().rings(P, N, mat, pid)
    if ends:
        for i, s in ((0, -1), (-1, 1)):
            fan = np.array([[0, q, q + 1] for q in range(1, k - 1)])
            m.push(P[i], t[i] * s, fan, mat, pid)
    return m


def arc3(p0, p1, p2, k=8):
    """Bézier quadratique échantillonnée."""
    p0, p1, p2 = (np.asarray(q, float) for q in (p0, p1, p2))
    t = np.linspace(0, 1, k + 1)[:, None]
    return (1 - t) ** 2 * p0 + 2 * t * (1 - t) * p1 + t * t * p2


def lead(path, w, th, mat, pid=0):
    """Broche plate : ligne (s, z) dans le plan de sortie, largeur w, épaisseur th.

    Repère local : s vers +x, largeur le long de y.
    """
    p = np.asarray(path, float)
    d = np.diff(p, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    nv = np.concatenate([n[:1], n[:-1] + n[1:], n[-1:]])
    nv /= np.maximum((1 + np.concatenate([[1], np.sum(n[:-1] * n[1:], 1), [1]])) / 2, 0.3)[:, None] * 2 ** np.concatenate([[0], np.ones(len(n) - 1), [0]])[:, None]
    up, dn = p + nv * th / 2, p - nv * th / 2
    m = Mesh()
    h = w / 2
    for i in range(len(d)):
        for a, b, nn in ((up[i], up[i + 1], n[i]), (dn[i], dn[i + 1], -n[i])):
            q = [(a[0], -h, a[1]), (b[0], -h, b[1]), (b[0], h, b[1]), (a[0], h, a[1])]
            m.push(q, (nn[0], 0, nn[1]), [[0, 1, 2], [0, 2, 3]], mat, pid)
        for s in (-1, 1):
            q = [(up[i][0], s * h, up[i][1]), (up[i + 1][0], s * h, up[i + 1][1]),
                 (dn[i + 1][0], s * h, dn[i + 1][1]), (dn[i][0], s * h, dn[i][1])]
            m.push(q, (0, s, 0), [[0, 1, 2], [0, 2, 3]], mat, pid)
    e = d[-1]
    q = [(up[-1][0], -h, up[-1][1]), (up[-1][0], h, up[-1][1]), (dn[-1][0], h, dn[-1][1]), (dn[-1][0], -h, dn[-1][1])]
    m.push(q, (e[0], 0, e[1]), [[0, 1, 2], [0, 2, 3]], mat, pid)
    return m


# --- Texte ------------------------------------------------------------------

_FONTS = {}


def text(s, font, size, mat, pid=0, align="CENTER", track=1.0, shear=0.0):
    """Texte plat dans z = 0, tourné vers +z. size : hauteur de capitale en mm."""
    if font not in _FONTS:
        _FONTS[font] = bpy.data.fonts.load(font)
    cu = bpy.data.curves.new("t", "FONT")
    cu.body, cu.font, cu.align_x, cu.align_y = s, _FONTS[font], align, "CENTER"
    cu.space_character = track
    cu.shear = shear
    cu.resolution_u = 3
    cu.size = 1.0
    ob = bpy.data.objects.new("t", cu)
    bpy.context.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.calc_loop_triangles()
    v = np.array([tuple(q.co) for q in me.vertices], float).reshape(-1, 3)
    t = np.array([tuple(q.vertices) for q in me.loop_triangles], int).reshape(-1, 3)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    m = Mesh()
    if len(v):
        m.push(v * (size / 0.70), (0, 0, 1), t, mat, pid)
    return m


def orient(a):
    """Remet chaque triangle dans le sens de ses normales."""
    v, n, t = a["v"], a["n"], a["t"]
    g = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    keep = np.linalg.norm(g, axis=1) > 1e-9
    s = np.sum(g * (n[t[:, 0]] + n[t[:, 1]] + n[t[:, 2]]), 1)
    t = np.where((s < 0)[:, None], t[:, [0, 2, 1]], t)
    a["t"] = t[keep]
    return a
