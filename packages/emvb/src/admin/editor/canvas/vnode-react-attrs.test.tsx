import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { act } from "react";
import { cleanup, mount } from "../../../../test/dom/mount.ts";
import { vnodeToReact } from "./vnode-react.tsx";

afterEach(cleanup);

describe("W-804 the canvas spells HTML attributes the way React expects", () => {
  test("fetchpriority, srcset, playsinline, autoplay and datetime render without a React warning", async () => {
    const error = spyOn(console, "error").mockImplementation(() => {});
    try {
      const root = await mount(
        vnodeToReact({
          tag: "div",
          attrs: {},
          children: [
            {
              tag: "img",
              attrs: { src: "/a.png", alt: "A", fetchpriority: "high", srcset: "/a.png 1x" },
              children: [],
            },
            {
              tag: "video",
              attrs: { src: "/v.mp4", playsinline: "", autoplay: "", muted: "" },
              children: [],
            },
            { tag: "time", attrs: { datetime: "2026-10-20" }, children: ["Oct 20"] },
          ],
        }),
      );
      await act(async () => {});
      const messages = error.mock.calls.map((call) => call.map(String).join(" "));
      expect(messages.filter((m) => m.includes("Invalid DOM property"))).toEqual([]);
      const img = root.querySelector("img");
      expect(img?.getAttribute("fetchpriority")).toBe("high");
      expect(img?.getAttribute("srcset")).toBe("/a.png 1x");
      expect(root.querySelector("time")?.getAttribute("datetime")).toBe("2026-10-20");
    } finally {
      error.mockRestore();
    }
  });
});

describe("W1171-4 a canvas background video is muted like the published one", () => {
  test("muted is written as an attribute, not only set as a property", async () => {
    // As in browsers, the `muted` property doesn't touch the attribute (happy-dom reflects it).
    const proto = window.HTMLMediaElement.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, "muted");
    const state = new WeakMap<object, boolean>();
    Object.defineProperty(proto, "muted", {
      configurable: true,
      get(this: HTMLMediaElement) {
        return state.get(this) ?? this.hasAttribute("muted");
      },
      set(this: HTMLMediaElement, value: boolean) {
        state.set(this, !!value);
      },
    });
    try {
      const root = await mount(
        vnodeToReact({
          tag: "video",
          attrs: { class: "emvb-bg-video", src: "/v.mp4", autoplay: "", muted: "", loop: "" },
          children: [],
        }),
      );
      const video = root.querySelector("video");
      expect(video?.hasAttribute("muted")).toBe(true);
      expect(video?.hasAttribute("autoplay")).toBe(true);
      expect(video?.muted).toBe(true);
    } finally {
      if (original) Object.defineProperty(proto, "muted", original);
    }
  });
});
