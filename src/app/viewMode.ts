// 网址参数 ?view=xxx 决定用哪种相机：
// 带参数 = 固定机位（检查模型用），不带 = 跟随人物的相机（正常游玩）。
// 在这里解析一次，App 和 Hud 都从这里读，免得两处各写一遍。

/** 网址里 view 参数的值，例如 'top'。没有这个参数时是 null。 */
export const viewParam = new URLSearchParams(window.location.search).get('view')

/** 是否处于「固定机位检查」模式。 */
export const inspecting = viewParam !== null

/**
 * 网址里 day 参数的值（1~81），例如 ?day=36 直接跳到三九末。
 * 没有参数、或者数字不合法时是 null，时间轴就用自己的记忆。
 */
const dayRaw = new URLSearchParams(window.location.search).get('day')
const dayParsed = dayRaw === null ? Number.NaN : Number(dayRaw)
export const dayParam =
  dayRaw !== null && Number.isFinite(dayParsed) ? Math.max(1, Math.min(81, Math.round(dayParsed))) : null

/** 网址里 story 参数的值（'opening' | 'acts' | 'roam'），用来直接检查某一阶段的画面。 */
export const storyParam = new URLSearchParams(window.location.search).get('story')
