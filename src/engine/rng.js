(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  class RNG {
    constructor(seed) {
      this.seed = (seed >>> 0) || (Date.now() >>> 0);
      this._state = this.seed;
    }

    // Mulberry32
    next() {
      let t = (this._state += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    int(min, max) {
      return min + Math.floor(this.next() * (max - min + 1));
    }

    chance(p) {
      return this.next() < p;
    }

    pick(arr) {
      if (!arr || arr.length === 0) return null;
      return arr[Math.floor(this.next() * arr.length)];
    }

    shuffle(arr) {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    }
  }

  G.RNG = RNG;
})(typeof globalThis !== 'undefined' ? globalThis : window);
