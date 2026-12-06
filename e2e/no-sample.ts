// 「サンプルを自動で入れるかを決め終えた」の印だけを入れた状態（src/app/SampleStudies.tsx の SAMPLE_DONE_KEY）。
// 研究手順 0 本から始めるテストのため、playwright.config.ts の storageState と、自分で作る context に使う。サンプルを確かめるのは e2e/sample.spec.ts
export const NO_SAMPLE = {
  cookies: [],
  origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'joban-tree.sample-offered', value: '1' }] }],
};
