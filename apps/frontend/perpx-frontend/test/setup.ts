/**
 * Test preload: gives every test a browser-like DOM (happy-dom) and
 * unmounts React trees between tests so state never leaks across cases.
 */
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register();

const { afterEach } = await import("bun:test");
const { cleanup } = await import("@testing-library/react");

afterEach(() => {
  cleanup();
});
