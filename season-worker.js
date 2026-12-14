'use strict';
importScripts('./world.js', './engine.js');

self.onmessage = ({data: career}) => {
  try {
    const advanced = FM.nextSeason(career, progress => self.postMessage({progress}));
    if (!advanced) throw new Error('남은 시즌 일정을 먼저 완료해 주세요.');
    self.postMessage({career});
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
