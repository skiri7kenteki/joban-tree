// LINE などアプリの中のブラウザの見分け方
import { describe, expect, it } from 'vitest';
import { isInAppBrowser, isLineBrowser } from '../../src/inAppBrowser';

const LINE_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SC-51D Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Line/14.20.1/IAB';
const LINE_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

describe('アプリ内ブラウザの見分け', () => {
  it('LINE（Android・iPhone）を見分ける', () => {
    expect(isLineBrowser(LINE_ANDROID)).toBe(true);
    expect(isLineBrowser(LINE_IOS)).toBe(true);
    expect(isInAppBrowser(LINE_ANDROID)).toBe(true);
  });
  it('いつもの Chrome・Safari はアプリ内ブラウザではない', () => {
    expect(isLineBrowser(CHROME_ANDROID)).toBe(false);
    expect(isLineBrowser(SAFARI_IOS)).toBe(false);
    expect(isInAppBrowser(CHROME_ANDROID)).toBe(false);
    expect(isInAppBrowser(SAFARI_IOS)).toBe(false);
  });
});
