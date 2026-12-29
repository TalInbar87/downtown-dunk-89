import { describe, it, expect } from 'vitest';
import { precacheList, swSource } from './sw.mjs';

describe('service worker build', () => {
  const files = ['index.html', 'assets/index-abc.js', 'assets/index-abc.css', 'assets/rubik.woff2', 'icon-192.png', 'manifest.webmanifest', 'sw.js', 'assets/index-abc.js.map', '.DS_Store'];

  it('precaches the start page and every built file except the worker, maps and dotfiles', () => {
    const list = precacheList(files);
    expect(list[0]).toBe('./');
    expect(list).toContain('index.html');
    expect(list).toContain('assets/index-abc.js');
    expect(list).toContain('assets/rubik.woff2');
    expect(list).toContain('manifest.webmanifest');
    expect(list).not.toContain('sw.js');
    expect(list).not.toContain('assets/index-abc.js.map');
    expect(list).not.toContain('.DS_Store');
  });

  it('uses forward slashes for files found on Windows', () => {
    expect(precacheList(['assets\\a.js'])).toContain('assets/a.js');
  });

  it('writes a worker with a versioned cache and the file list', () => {
    const src = swSource(['./', 'index.html', 'assets/a.js'], 'v123');
    expect(src).toContain('"dd89-v123"');
    expect(src).toContain('"assets/a.js"');
    expect(src).toContain("addEventListener('fetch'");
    expect(() => new Function(src)).not.toThrow(); // valid JavaScript
  });

  it('refuses an unsafe version string', () => {
    expect(() => swSource(['./'], 'a"b')).toThrow();
  });
});
