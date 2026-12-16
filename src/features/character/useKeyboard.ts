import { useEffect, useRef } from 'react'

/** 当前按下了哪些方向键。 */
export interface MoveKeys {
  forward: boolean
  backward: boolean
  left: boolean
  right: boolean
}

const EMPTY: MoveKeys = { forward: false, backward: false, left: false, right: false }

/**
 * 监听键盘，得到「前后左右四个方向有没有被按住」。
 *
 * 返回的是一个 ref（引用），不是普通的值：键盘状态变化很频繁，
 * 用 ref 的话人物组件每帧直接读最新值，不会引起重新渲染。
 */
export function useKeyboard() {
  const keys = useRef<MoveKeys>({ ...EMPTY })

  useEffect(() => {
    // 把按键代码（code）对应到方向。code 用的是物理键位，WASD 和方向键都支持。
    const apply = (code: string, down: boolean) => {
      switch (code) {
        case 'KeyW':
        case 'ArrowUp':
          keys.current.forward = down
          break
        case 'KeyS':
        case 'ArrowDown':
          keys.current.backward = down
          break
        case 'KeyA':
        case 'ArrowLeft':
          keys.current.left = down
          break
        case 'KeyD':
        case 'ArrowRight':
          keys.current.right = down
          break
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      // 焦点在时间轴滑块上时，方向键留给滑块用；
      // 否则拖完滑块再按方向键，滑块会跟着乱跳。点一下三维画面就能恢复方向键移动。
      if (event.target instanceof HTMLInputElement && event.code.startsWith('Arrow')) return
      apply(event.code, true)
    }
    const onKeyUp = (event: KeyboardEvent) => apply(event.code, false)
    // 窗口失去焦点时收不到「松开」事件，所以手动把按键全部清掉，避免人物一直走。
    const onBlur = () => {
      keys.current = { ...EMPTY }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  return keys
}
