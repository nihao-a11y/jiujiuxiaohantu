import { OrbitControls, PerspectiveCamera } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Suspense, useMemo } from 'react'
import * as THREE from 'three'
import { World } from '../features/world/World'
import { StoryLayer } from '../features/story/StoryLayer'
import { Hud } from './Hud'
import { PLANET, PLUM_PLACEMENT } from './sceneConfig'
import { inspecting, viewParam } from './viewMode'

// 网址后面加 ?view=top 之类的参数，可以直接切到指定机位，方便检查模型。
// 例如：http://localhost:5173/?view=top
// 不加参数就是正常模式：相机跟着人物走。
const view = viewParam ?? 'iso'

/**
 * 几个预设机位。
 * position 是相机位置，target 是相机盯着的点。坐标单位是米，原点是星球中心，
 * 四合院在星球最高点（y = PLANET.radius）。
 */
const VIEWS = {
  // 斜上方整体视角：能看到整颗星球和包在上面的四合院。
  iso: { position: [66, 84, 78], target: [0, 20, 0] },
  // 正上方俯视整颗星球。
  top: { position: [0, 170, 0.01], target: [0, PLANET.radius, 0] },
  // 俯视四合院本身，用来看平面布局。
  court: { position: [0, PLANET.radius + 95, 0.01], target: [0, PLANET.radius, 0] },
  // 从正面平视。
  front: { position: [0, 30, 150], target: [0, 12, 0] },
  // 从侧面平视，用来看四合院和星球表面的贴合情况。
  side: { position: [150, 30, 0], target: [0, 12, 0] },
  // 梅花树近景，用来看树和庭院地面接得对不对。
  plum: {
    position: [
      PLUM_PLACEMENT.position[0] + 7,
      PLUM_PLACEMENT.position[1] + 3.4,
      PLUM_PLACEMENT.position[2] + 10,
    ],
    target: [
      PLUM_PLACEMENT.position[0],
      PLUM_PLACEMENT.position[1] + 3,
      PLUM_PLACEMENT.position[2],
    ],
  },
} as const

type ViewName = keyof typeof VIEWS

/**
 * 检视相机：固定机位 + 鼠标拖动环绕，只在网址带 ?view= 参数时使用。
 * 平时（正常模式）用的是跟随人物的 FollowCamera。
 */
function InspectionCamera() {
  const current = VIEWS[(view as ViewName) in VIEWS ? (view as ViewName) : 'iso']
  const target = useMemo(() => new THREE.Vector3(...current.target), [current])

  return (
    <>
      {/* makeDefault 表示「把这台相机设为当前渲染用的相机」。 */}
      <PerspectiveCamera makeDefault position={current.position} fov={35} near={0.5} far={800} />

      {/* OrbitControls：鼠标左键拖动绕 target 旋转，滚轮缩放。enableDamping 让停止时有一点惯性。 */}
      <OrbitControls
        makeDefault
        target={target}
        enableDamping
        dampingFactor={0.08}
        minDistance={8}
        maxDistance={400}
      />
    </>
  )
}

/**
 * 应用根组件：左边是三维画布（Canvas），上面浮着界面文字（Hud）。
 */
export default function App() {
  return (
    <div className="stage">
      {/* Canvas 是 React Three Fiber 提供的画布组件，里面写的都是三维场景。
          shadows 打开阴影；dpr 限制高分屏的渲染倍率，1~2 之间，避免太卡。
          camera 里的参数是「跟随相机」用的默认相机：视野 55 度，能看到 1200 米远的东西。 */}
      <Canvas shadows dpr={[1, 2]} camera={{ fov: 55, near: 0.3, far: 1200 }}>
        {/* 带 ?view= 参数时用固定机位；否则相机由 World 里的跟随相机接管。 */}
        {inspecting && <InspectionCamera />}

        {/* Suspense：模型还在加载时先什么都不画，加载完再把 World 放进来。 */}
        <Suspense fallback={null}>
          <World />
        </Suspense>
      </Canvas>

      {/* Hud 是普通网页元素，不在三维场景里，所以放在 Canvas 外面。 */}
      <Hud />

      {/* 叙事覆盖层：加载页、开卷页、遮罩转场、四幕提示词、篇章过场，浮在 Hud 之上。 */}
      <StoryLayer />
    </div>
  )
}
