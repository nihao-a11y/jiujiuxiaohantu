import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { dayParam } from '../../app/viewMode'

export type Scheme = 'plum' | 'text' | 'weather'
export type Weather = 'sunny' | 'cloudy' | 'rain' | 'wind' | 'snow'
export interface DayRecord { weather: Weather; note: string; updatedAt: string }
export type RecordMap = Record<string, DayRecord>
export type Records = Record<Scheme, RecordMap>

interface TimelineState {
  day: number
  scheme: Scheme
  playing: boolean
  speed: number
  records: Records
  selectedDay: number | null
  toast: string
  setDay: (day: number) => void
  selectDay: (day: number) => void
  setScheme: (scheme: Scheme) => void
  togglePlay: () => void
  setSpeed: (speed: number) => void
  recordDay: (weather: Weather, note: string) => void
  removeRecord: () => void
  reset: () => void
  notify: (message: string) => void
}

export const STORAGE_KEY = 'jiujiu-xiaohantu-timeline-v1'
export const WEATHER: Record<Weather, { label: string; color: string; glyph: string }> = {
  sunny: { label: '晴', color: '#b84a3a', glyph: '○' },
  cloudy: { label: '阴', color: '#607f9e', glyph: '◐' },
  rain: { label: '雨', color: '#5f8b70', glyph: '≋' },
  wind: { label: '风', color: '#c79b3d', glyph: '⌁' },
  snow: { label: '雪', color: '#f6f3e9', glyph: '✳' },
}
export const SCHEME_INFO: Record<Scheme, { name: string; action: string; intro: string }> = {
  plum: { name: '染梅', action: '点染今日梅花', intro: '一枝一九，一朵一日。点染八十一朵，等春风抵达枝头。' },
  text: { name: '填字', action: '填写今日一笔', intro: '九字各九画，日书一笔。让“亭前垂柳珍重待春风”慢慢显影。' },
  weather: { name: '圈记', action: '圈记今日天气', intro: '一日一圈，五色记气象。将冬日生活收进一卷个人档案。' },
}
export const NINE_NAMES = ['一九', '二九', '三九', '四九', '五九', '六九', '七九', '八九', '九九']
export const NINE_SUBTITLES = ['冬至初起', '寒意渐深', '隆冬封藏', '冰上行走', '春信未显', '沿河看柳', '河面初开', '雁来有信', '耕牛遍地']
export const NINE_NOTES = [
  '雪落无声，梅枝初醒',
  '寒意渐深，炉暖茶香',
  '三九苦寒，静候春信',
  '冰上行走，大寒藏冬',
  '五九春信，枝头含苞',
  '沿河看柳，河冰将开',
  '河面初开，梅影初动',
  '雁来有信，春风渐近',
  '耕牛遍地，花开满枝',
]
// 文字式九字必须用繁体「風」（九画）；「垂」的九画写法【待查】，见 00 号第六节。
export const CHARACTERS = '亭前垂柳珍重待春風'.split('')
// 三篇章各含三个九，各 27 天（00 号第四节）。
export const CHAPTERS = [
  { name: '寒意初生', range: [1, 27], text: '雪落无声，梅枝初醒' },
  { name: '隆冬至寒', range: [28, 54], text: '三九封藏，静候春信' },
  { name: '春信渐至', range: [55, 81], text: '河开柳动，花满枝头' },
]
// 环境关键帧：day 是数九第几天，数值是画面参数。
// label 只写物候阶段，不写节气名——节气与数九日期的对应关系【待核对】，核对前不得在界面显示节气名。
export const SEASONS = [
  { day: 1, sky: '#c8d4d6', ground: '#dce2df', snow: 0.78, bloom: 0.06, light: '#fff1d4', intensity: 2.1, label: '初雪' },
  { day: 27, sky: '#c4d3d6', ground: '#d8dfdc', snow: 1, bloom: 0.18, light: '#ffe8ca', intensity: 1.95, label: '寒深' },
  { day: 45, sky: '#b9cbd1', ground: '#d5dcda', snow: 0.92, bloom: 0.42, light: '#ffddb5', intensity: 2.0, label: '藏冬' },
  { day: 63, sky: '#d3dcd6', ground: '#d5d9cf', snow: 0.24, bloom: 0.78, light: '#ffe0ad', intensity: 2.25, label: '柳信' },
  { day: 81, sky: '#dce2d3', ground: '#dcdccf', snow: 0, bloom: 1, light: '#ffdf9d', intensity: 2.35, label: '春近' },
]

const emptyRecords = (): Records => ({ plum: {}, text: {}, weather: {} })
const isRecordMap = (value: unknown): value is RecordMap => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(([day, record]) => {
    const item = record as DayRecord
    return Number(day) >= 1 && Number(day) <= 81 && WEATHER[item.weather] && typeof item.note === 'string' && typeof item.updatedAt === 'string'
  })
}

export const useTimelineStore = create<TimelineState>()(persist((set, get) => ({
  day: dayParam ?? 1,
  scheme: 'plum',
  playing: false,
  speed: 1,
  selectedDay: null,
  records: emptyRecords(),
  toast: '',
  setDay: day => {
    const target = Math.max(1, Math.min(81, Math.round(day)))
    set({ day: target, playing: false, selectedDay: null })
  },
  selectDay: day => set({ day: Math.max(1, Math.min(81, Math.round(day))), playing: false, selectedDay: null }),
  setScheme: scheme => set({ scheme }),
  togglePlay: () => {
    const { day, playing } = get()
    if (!playing && day >= 81) set({ day: 1, playing: true, selectedDay: null })
    else set({ playing: !playing })
  },
  setSpeed: speed => set({ speed }),
  recordDay: (weather, note) => set(state => ({
    records: { ...state.records, [state.scheme]: { ...state.records[state.scheme], [state.day]: { weather, note: note.trim().slice(0, 120), updatedAt: new Date().toISOString() } } },
    toast: `${NINE_NAMES[Math.floor((state.day - 1) / 9)]}第${['一', '二', '三', '四', '五', '六', '七', '八', '九'][(state.day - 1) % 9]}日已落笔`,
  })),
  removeRecord: () => set(state => {
    const next = { ...state.records[state.scheme] }
    delete next[state.day]
    return { records: { ...state.records, [state.scheme]: next }, toast: '本日记录已清除' }
  }),
  reset: () => set({ day: 1, playing: false, records: emptyRecords(), selectedDay: null, toast: '画卷已重新展开' }),
  notify: toast => set({ toast }),
}), {
  name: STORAGE_KEY,
  partialize: state => ({ day: state.day, scheme: state.scheme, speed: state.speed, records: state.records }),
  merge: (saved, current) => {
    const value = saved as Partial<TimelineState> | undefined
    if (!value || !value.records || !['plum', 'text', 'weather'].every(key => isRecordMap(value.records?.[key as Scheme]))) return current
    const merged = { ...current, ...value, playing: false, selectedDay: null, toast: '' }
    // 网址里写了 ?day= 时，以网址为准，方便直接检查某一天的画面。
    return dayParam === null ? merged : { ...merged, day: dayParam }
  },
}))

export function dayName(day: number) {
  return `${NINE_NAMES[Math.floor((day - 1) / 9)]}第${['一', '二', '三', '四', '五', '六', '七', '八', '九'][(day - 1) % 9]}日`
}

export function seasonAt(day: number) {
  const clamped = Math.max(1, Math.min(81, day))
  let index = SEASONS.findIndex(item => item.day >= clamped)
  if (index <= 0) return { ...SEASONS[0], from: SEASONS[0], to: SEASONS[0], mix: 0 }
  const from = SEASONS[index - 1]
  const to = SEASONS[index]
  return { ...to, from, to, mix: (clamped - from.day) / (to.day - from.day) }
}
