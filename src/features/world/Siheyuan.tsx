import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

const MODEL_URL = '/assets/models/siheyuan-whitebox.glb'

// 白模材质：整个四合院共用一种浅色材质，只看形体，不看颜色。
// 后期贴图做好后，把 whiteBox 关掉，模型就会用回它自带的材质。
const whiteBoxMaterial = new THREE.MeshStandardMaterial({
  color: '#ebe9e3',
  roughness: 0.9,
  metalness: 0,
})

// 版画材质：四幕里的院落是淡彩平涂——不用贴图，只受一层柔和的天光，所以形体还在、颜色很浅。
const printMaterial = new THREE.MeshLambertMaterial({ color: '#e9e4d8' })

/**
 * 四合院模型。
 *
 * 模型文件是由 art-source/tools/build-whitebox.mjs 从原始 GLB 处理出来的：
 * 4576 个零散构件合并成一个网格、简化、切碎，最后整座弯到星球表面上。
 * 原始文件 103 MB，浏览器加载太慢；处理后 10 MB，一次绘制就能画完。
 *
 * 模型里已经是世界坐标（星球中心在原点），所以这里不需要再摆放。
 */
export function Siheyuan({ whiteBox = true, print = false }: { whiteBox?: boolean; print?: boolean }) {
  // useGLTF 会去加载模型。加载完成前组件会「挂起」，所以外面要包一层 Suspense。
  const gltf = useGLTF(MODEL_URL)
  const scene = useMemo(() => gltf.scene, [gltf])

  useEffect(() => {
    scene.traverse((object) => {
      // traverse 会遍历模型里的每一个子对象；只有网格（Mesh）才需要设材质和阴影。
      if (!(object instanceof THREE.Mesh)) return
      object.castShadow = !print
      object.receiveShadow = !print

      // 第一次遍历时把模型自带的材质记下来，这样以后关掉白模能换回去。
      const original = object.userData.originalMaterial ?? object.material
      object.userData.originalMaterial = original
      object.material = print ? printMaterial : whiteBox ? whiteBoxMaterial : original
    })
  }, [scene, whiteBox, print])

  return <primitive object={scene} />
}

// 提前开始下载模型，等组件真正渲染时就不用再等。
useGLTF.preload(MODEL_URL)
