import { CHAPTERS, dayName, NINE_NAMES, useTimelineStore } from '../features/timeline/timelineStore'
import { useStoryStore } from '../features/story/storyStore'
import { inspecting } from './viewMode'

/**
 * 界面文字层（HUD）。
 * 现在只有最基本的时间轴：拖动它可以看时间系统怎么驱动天色、雪量和梅花。
 * 后面阶段会逐步换成正式作品的界面。
 */
export function Hud() {
  const day = useTimelineStore((state) => state.day)
  const setDay = useTimelineStore((state) => state.setDay)
  const stage = useStoryStore((state) => state.stage)

  // 序幕和开卷页期间把操作界面收起来，只留画面和字卡。
  const bare = !inspecting && stage !== 'roam'

  // 第几个九：每九 9 天，day 从 1 开始，所以先减 1 再除。
  const nineIndex = Math.floor((day - 1) / 9)

  // 这一天属于哪个篇章：找到区间包含 day 的那一章。
  const chapter = CHAPTERS.find((item) => day >= item.range[0] && day <= item.range[1])!

  return (
    <div className="hud">
      {/* 开卷页与引导部分有自己的居中标题，左上角这份先藏起来避免重复。 */}
      {(inspecting || stage === 'roam') && (
        <div className="title">
          <h1>九九消寒图</h1>
          <p>阶段 3 · 序幕与篇章（白模）</p>
        </div>
      )}

      {/* 两种模式给两种提示：检查模型时只有鼠标，游玩时多了键盘移动。 */}
      {!bare &&
        (inspecting ? (
          <div className="hint">
            鼠标左键拖动：旋转视角
            <br />
            滚轮：缩放
            <br />
            去掉网址里的 ?view= 回到人物视角
          </div>
        ) : (
          <div className="hint">
            W A S D / 方向键：移动
            <br />
            鼠标左键拖动：转动视角
            <br />
            滚轮：拉近拉远
          </div>
        ))}

      {!bare && (
        <div className="timeline panel">
          <div className="meta">
            <strong>{dayName(day)}</strong>
            <span>
              {chapter.name} · 第 {day} / 81 日
            </span>
          </div>

          <input
            type="range"
            min={1}
            max={81}
            value={day}
            onChange={(event) => setDay(Number(event.target.value))}
            aria-label="八十一日时间轴"
          />

          <div className="nines">
            {NINE_NAMES.map((name, index) => (
              <span key={name} className={index === nineIndex ? 'active' : ''}>
                {name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
