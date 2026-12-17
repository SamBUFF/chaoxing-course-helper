import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRecoverableTarget } from '../scripts/lib-cdp.mjs';

const infos = [
  { type: 'page', targetId: 'home', url: 'https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/stu?courseid=267031654&clazzid=158351751' },
  { type: 'page', targetId: 'detect', url: 'https://detect.chaoxing.com/api/monitor_temp?mes=courseid%3D267031654' },
  { type: 'page', targetId: 'other', url: 'https://mooc1.chaoxing.com/mycourse/studentstudy?chapterId=123&courseId=999&clazzid=1' },
  { type: 'page', targetId: 'study', url: 'https://mooc1.chaoxing.com/mycourse/studentstudy?chapterId=1298019971&courseId=267031654&clazzid=158351751' },
  { type: 'iframe', targetId: 'iframe', url: 'https://mooc1.chaoxing.com/mycourse/studentstudy?chapterId=1298019971&courseId=267031654' },
];

test('仅接管同课程的真实 studentstudy 页，不碰课程首页和 detect 风控页', () => {
  const hit = pickRecoverableTarget(infos, '267031654');
  assert.equal(hit?.targetId, 'study');
});

test('课程不匹配或没有学习页时返回 null', () => {
  assert.equal(pickRecoverableTarget(infos, '267031655'), null);
  assert.equal(pickRecoverableTarget(infos.slice(0, 3), '267031654'), null);
  assert.equal(pickRecoverableTarget([], '267031654'), null);
});
