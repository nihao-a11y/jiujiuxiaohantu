// 从 React 导入 StrictMode（严格模式）。
// 它会在开发阶段帮我们检查一些不规范的写法，不会改变最终上线效果。
import { StrictMode } from 'react'

// createRoot 的作用：告诉 React「请把我们的组件渲染到哪个 HTML 元素里」。
import { createRoot } from 'react-dom/client'

// 导入全局样式文件。CSS 需要被 import 进来，Vite 才会把它打包进网页。
import './index.css'

// 导入根组件 App。./App.tsx 表示「当前文件夹下的 App.tsx 文件」。
import App from './app/App.tsx'

// document.getElementById('root') 找到 index.html 里 id="root" 的那个 div。
// 末尾的 ! 是 TypeScript 的语法，意思是「我确定它一定存在，不用报错」。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
