import { useProgress } from '@react-three/drei'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CHAPTERS, useTimelineStore } from '../timeline/timelineStore'
import { useStoryStore } from './storyStore'
import { wind } from './windState'

const CHAPTER_NUMERALS = ['一', '二', '三']

/** 第一幕的提示词：按清场进度换。文字是暂定的，后期再定稿。 */
const WIND_PROMPTS = [
  { until: 0.08, title: '秋末', body: '顺着风，向左横扫' },
  { until: 0.55, title: '风起', body: '叶子在走，冬天在后头' },
  { until: 0.999, title: '秋尽', body: '最后几片，还挂在枝上' },
  { until: 2, title: '冬来', body: '秋天最后的叶子，都落完了' },
]

/** 画面里的风线：几笔顺着风向走的淡墨线，风越大越清楚。斜度和遮罩转场一样，落在左上角的留白里。 */
const WIND_PATHS = [
  'M 290 480 C 380 410, 460 330, 560 220',
  'M 470 530 C 550 470, 620 410, 700 330',
]

function WindLines() {
  const svg = useRef<SVGSVGElement>(null)

  useEffect(() => {
    let frame = 0
    const tick = () => {
      svg.current?.style.setProperty('opacity', String(0.16 + 0.84 * wind.strength))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <svg ref={svg} className="wind-lines" viewBox="0 0 1600 1000" preserveAspectRatio="none">
      {WIND_PATHS.map((path, index) => (
        <path key={path} d={path} style={{ animationDelay: `${-index * 1.3}s` }} />
      ))}
    </svg>
  )
}

/**
 * 斜向遮罩转场：一道宣纸从右上斜扫到左下盖住旧画面，纸后露出新的四幕世界。
 *
 * 纸和前沿那一线墨都是斜着放的整块矩形，每帧只改 transform——由合成器直接算，不重绘整屏，所以转场不卡。
 * 扫的方向和第一幕的风一致：右上 → 左下。
 */
function Wipe({ onCovered, onDone }: { onCovered: () => void; onDone: () => void }) {
  const paper = useRef<HTMLDivElement>(null)
  const ink = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const DURATION = 1700
    // 纸盖满画面后停一小会儿，等新场景挂上来再揭开。
    const HOLD_MS = 140
    const width = window.innerWidth
    // 斜着量的话，整屏从右上角到左下角有多长。
    const reach = (window.innerWidth + window.innerHeight) / Math.SQRT2
    let frame = 0
    let last = performance.now()
    let elapsed = 0
    let coveredAt = -1

    // 矩形绕左上角转 135°：它的长边朝左下，offset 是后沿沿这条边的位置。
    const place = (element: HTMLDivElement | null, offset: number, size: number) => {
      if (!element) return
      element.style.width = `${size}px`
      element.style.height = `${reach}px`
      element.style.transform = `rotate(135deg) translate3d(${offset.toFixed(1)}px, ${-reach}px, 0)`
    }

    const tick = (now: number) => {
      // 帧间隔封顶：机器再卡，遮罩也只是变慢，不会跳过「盖满」那一下。
      const step = Math.min(now - last, 100)
      last = now
      if (coveredAt < 0 || now - coveredAt >= HOLD_MS) elapsed += step

      const t = Math.min(1, elapsed / DURATION)
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      // 前沿先扫过整个屏幕（盖住旧画面），后沿再跟着扫过去（露出新画面）。
      const lead = -width / Math.SQRT2 + ease * 2 * reach
      place(paper.current, lead - reach, reach)
      place(ink.current, lead, 10)
      if (coveredAt < 0 && ease >= 0.5) {
        coveredAt = now
        onCovered()
      }
      if (t < 1) {
        frame = requestAnimationFrame(tick)
      } else {
        onDone()
      }
    }
    // 挂上就先摆到起点，免得第一帧整屏都是纸。
    place(paper.current, -width / Math.SQRT2 - reach, reach)
    place(ink.current, -width / Math.SQRT2, 10)
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [onCovered, onDone])

  return (
    <div className="wipe">
      <div ref={paper} className="paper" />
      <div ref={ink} className="ink" />
    </div>
  )
}

/**
 * 叙事覆盖层：加载页、开卷页、遮罩转场、第一幕的提示词、漫游后的篇章字卡。
 * 它是普通网页元素，浮在三维画布上面，不进场景。
 */
export function StoryLayer() {
  const stage = useStoryStore((state) => state.stage)
  const gale = useStoryStore((state) => state.gale)
  const enter = useStoryStore((state) => state.enter)
  const finishAct = useStoryStore((state) => state.finishAct)
  const day = useTimelineStore((state) => state.day)
  // 模型加载进度：drei 订阅的是全局 LoadingManager，在 Canvas 外也能用。
  const { progress: loadProgress } = useProgress()

  const [wiping, setWiping] = useState(false)
  const [chapterCard, setChapterCard] = useState<number | null>(null)
  const lastChapter = useRef<number | null>(null)

  // 篇章字卡：漫游中天数跨过篇章边界时浮一张字卡，几秒后自己淡出。
  useEffect(() => {
    const index = CHAPTERS.findIndex((item) => day >= item.range[0] && day <= item.range[1])
    const changed = lastChapter.current !== null && index !== lastChapter.current
    lastChapter.current = index
    if (!changed || stage !== 'roam' || index < 0) return
    setChapterCard(index)
    const timer = window.setTimeout(() => setChapterCard(null), 4600)
    return () => window.clearTimeout(timer)
  }, [day, stage])

  const prompt = WIND_PROMPTS.find((item) => gale < item.until) ?? WIND_PROMPTS[WIND_PROMPTS.length - 1]

  // 回调身份保持稳定：否则遮罩动画会在每次重渲染时从头再来。
  const handleCovered = useCallback(() => enter(), [enter])
  const handleDone = useCallback(() => setWiping(false), [])

  return (
    <>
      {stage === 'loading' && (
        <div className="veil story-loading">
          <div className="seal">九</div>
          <div className="bar">
            <i style={{ width: `${Math.round(loadProgress)}%` }} />
          </div>
          <p>{Math.round(loadProgress)}% · 正在铺纸研墨</p>
        </div>
      )}

      {stage === 'opening' && (
        <div className={`veil story-opening${wiping ? ' leaving' : ''}`}>
          <h1>九九消寒图</h1>
          <p>数九八十一日，画尽寒尽春来</p>
          <button onClick={() => setWiping(true)}>开 始</button>
        </div>
      )}

      {stage === 'acts' && (
        <div className="veil story-act">
          <div className="paper-grain" />
          <WindLines />
          {/* key 让提示词换一次就重播一次入场动画。 */}
          <div className="act-prompt">
            <div className="act-prompt-text" key={prompt.title}>
              <strong>{prompt.title}</strong>
              <p>{prompt.body}</p>
            </div>
          </div>
          {gale >= 1 && (
            <button className="story-enter" onClick={finishAct}>
              进入漫游
            </button>
          )}
          <button className="story-skip" onClick={finishAct}>
            跳过
          </button>
        </div>
      )}

      {stage === 'roam' && chapterCard !== null && (
        <div className="veil story-chapter">
          <div className="story-card">
            <span>第{CHAPTER_NUMERALS[chapterCard]}篇章</span>
            <strong>{CHAPTERS[chapterCard].name}</strong>
            <em>{CHAPTERS[chapterCard].text}</em>
          </div>
        </div>
      )}

      {wiping && <Wipe onCovered={handleCovered} onDone={handleDone} />}
    </>
  )
}
