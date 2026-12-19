(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  class EventBus {
    constructor() {
      this._listeners = {};
    }

    on(event, fn) {
      if (!this._listeners[event]) this._listeners[event] = [];
      this._listeners[event].push(fn);
      return () => this.off(event, fn);
    }

    off(event, fn) {
      const list = this._listeners[event];
      if (!list) return;
      this._listeners[event] = list.filter((f) => f !== fn);
    }

    emit(event, payload) {
      const list = this._listeners[event];
      if (list) {
        for (let i = 0; i < list.length; i++) {
          list[i](payload);
        }
      }
      const any = this._listeners['*'];
      if (any) {
        for (let i = 0; i < any.length; i++) {
          any[i]({ event, payload });
        }
      }
    }

    clear() {
      this._listeners = {};
    }
  }

  G.EventBus = EventBus;
})(typeof globalThis !== 'undefined' ? globalThis : window);
