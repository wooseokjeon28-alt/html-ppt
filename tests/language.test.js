const test = require('node:test');
const assert = require('node:assert/strict');
const language = require('../app/language.js');

test('system language follows browser locale while an explicit English choice wins', () => {
  assert.equal(language.shouldUseEnglish(null, 'ko-KR'), false);
  assert.equal(language.shouldUseEnglish(null, undefined), false);
  assert.equal(language.shouldUseEnglish(undefined, ''), false);
  assert.equal(language.shouldUseEnglish('system', 'ko'), false);
  assert.equal(language.shouldUseEnglish(undefined, 'en-US'), true);
  assert.equal(language.shouldUseEnglish('system', 'fr-FR'), true);
  assert.equal(language.shouldUseEnglish('en', 'ko-KR'), true);
  assert.equal(language.shouldUseEnglish('ko', 'en-US'), false);
  assert.equal(language.start(), false);
});

test('dictionary translates editor UI while unknown authored text stays intact', () => {
  assert.equal(language.translate('  더 보기  '), '  More options  ');
  assert.equal(language.translate('현재 페이지부터 발표'), 'Present from current page');
  assert.equal(language.translate('내보내기 형식'), 'Export format');
  assert.equal(language.translate('PDF · 모든 페이지'), 'PDF · All pages');
  assert.equal(language.translate('텍스트 박스'), 'Text box');
  assert.equal(language.translate('색상 HEX와 최근 색상'), 'Color HEX and recent colors');
  assert.equal(language.translate('포함된 폰트'), 'Included fonts');
  assert.equal(language.translate('줄 간격 자동 130% · 드래그하거나 화살표 키로 조절'), 'Line spacing 130% · Drag or use arrow keys to adjust');
  assert.equal(language.translate('선 추가 (L)'), 'Add line (L)');
  assert.equal(language.translate('페이지 색상: #fff\n작업공간 색상: 기본 그라데이션'), 'Page color: #fff\nWorkspace color: default gradient');
  assert.equal(language.translate('문서 제목'), 'Document title');
  assert.equal(language.translate('안녕하세요, 슬라이드'), '안녕하세요, 슬라이드');
});

test('dynamic labels retain comment and font names supplied by the user', () => {
  assert.equal(language.translate('코멘트 #12 미리보기: 예산 변경 요청'), 'Comment #12 preview: 예산 변경 요청');
  assert.equal(language.translate('코멘트 #4 · 2페이지 · 대기 중'), 'Comment #4 · page 2 · Pending');
  assert.equal(language.translate('원래 폰트 (나눔고딕)'), 'Original font (나눔고딕)');
});
