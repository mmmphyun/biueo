import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

interface FirebaseHeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

interface FirebaseConfig {
  hosting: {
    headers: FirebaseHeaderRule[];
  };
}

describe('PWA 정적 배포 및 보안 헤더 구성', () => {
  const rootDir = process.cwd();

  it('필수 PWA 아이콘 5종이 public/에 존재한다', () => {
    const requiredAssets = [
      'public/favicon.svg',
      'public/icons/icon-192.png',
      'public/icons/icon-512.png',
      'public/icons/icon-512-maskable.png',
      'public/icons/apple-touch-icon-180.png',
    ];
    for (const relPath of requiredAssets) {
      const fullPath = path.join(rootDir, relPath);
      expect(fs.existsSync(fullPath), `${relPath} missing`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(100);
    }
  });

  it('firebase.json이 /sw.js와 /manifest.webmanifest의 no-cache 및 엄격한 CSP를 유지한다', () => {
    const raw = fs.readFileSync(path.join(rootDir, 'firebase.json'), 'utf8');
    const config = JSON.parse(raw) as FirebaseConfig;
    const rules = config.hosting.headers;

    const swRule = rules.find((r) => r.source === '/sw.js');
    expect(swRule?.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'no-cache',
    });

    const manifestRule = rules.find((r) => r.source === '/manifest.webmanifest');
    expect(manifestRule?.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'no-cache',
    });
    expect(manifestRule?.headers).toContainEqual({
      key: 'Content-Type',
      value: 'application/manifest+json; charset=utf-8',
    });

    const globalRule = rules.find((r) => r.source === '**');
    const csp = globalRule?.headers.find((h) => h.key === 'Content-Security-Policy')?.value;
    expect(csp).toBeDefined();
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
  });

  it('중복 GitHub Actions ci.yml이 제거되고 ci-deploy.yml만 남아 있다', () => {
    expect(fs.existsSync(path.join(rootDir, '.github/workflows/ci.yml'))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, '.github/workflows/ci-deploy.yml'))).toBe(true);
  });
});
