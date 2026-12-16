import { create } from 'zustand'
import { inspecting, storyParam } from '../../app/viewMode'
import { useTimelineStore } from '../timeline/timelineStore'
import { wind } from './windState'

/**
 * 叙事流程的四个阶段：
 * loading  模型还在加载；
 * opening  开卷页：星球缓转 + 墨点漂移作背景，标题与「开始」在下方；
 * acts     四幕（东方版画风格）：第一幕《起风》；
 * roam     正常游玩：跟随相机 + 时间轴界面。
 */
export type StoryStage = 'loading' | 'opening' | 'acts' | 'roam'

interface StoryState {
  stage: StoryStage
  /** 第一幕清场进度 0~1（已量化，界面只按它换提示词）。 */
  gale: number
  setLoaded: () => void
  enter: () => void
  finishAct: () => void
  setGale: (gale: number) => void
}

/** 起始阶段：检查模型（?view=）直接进游玩；?story= 可以指定从哪一阶段开始看。 */
function initialStage(): StoryStage {
  if (inspecting) return 'roam'
  if (storyParam === 'acts' || storyParam === 'roam' || storyParam === 'opening') {
    return storyParam
  }
  return 'loading'
}

export const useStoryStore = create<StoryState>()((set) => ({
  stage: initialStage(),
  gale: wind.gale,
  // 模型加载完（World 真正挂载）才会调用；重复调用无副作用。
  setLoaded: () => set((state) => (state.stage === 'loading' ? { stage: 'opening' } : state)),
  // 点「开始」后由遮罩转场在完全盖住画面时调用。
  enter: () => set((state) => (state.stage === 'opening' ? { stage: 'acts' } : state)),
  // 第一幕清场后正式进入一九：数九从第 1 天起算（04 剧本第三节）。
  finishAct: () => {
    useTimelineStore.getState().setDay(1)
    set((state) => (state.stage === 'acts' ? { stage: 'roam' } : state))
  },
  // 进度没变时返回原状态，避免无意义地通知订阅者。
  setGale: (gale) => set((state) => (state.gale === gale ? state : { gale })),
}))
