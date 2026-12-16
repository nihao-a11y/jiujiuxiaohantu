# AGENTS.md

本文件是 AI 协作约束入口。开始任何改动前，先读 `docs/` 下的三份现行权威文档：

| 文档 | 管什么 |
|---|---|
| `docs/00_总体设计方案与剧本.md` | 作品需求唯一权威：叙事、美术、交互、文化内容、验收标准 |
| `docs/九九消寒图项目工程规范.md` | 技术与工程唯一权威：技术栈、目录、命名、资产、Git |
| `docs/ai辅助开发约束文档.md` | 人机协作与教学 |

冲突裁决：需求以 00 号文件为准，工程实现以工程规范为准，跨方向冲突时 00 号文件最高。发现文档间矛盾必须停下指出，不得自行选边。文档未写到的功能不要自行添加。

## 红线

- 美术风格：东方版画——线描 / 白描为主，辅以淡彩与套色。不做写实、电影感动态、花哨粒子、科幻光效。
- 文案与界面不出现任何具体城市、地点名称，统一称「北方三进四合院」。
- 文字式消寒图九字必须是繁体「亭前垂柳珍重待春風」；天气五色固定为晴红、阴蓝、雨绿、风黄、雪白；三种形制数量（81 瓣 / 81 画 / 81 圈）不得混淆。
- 文化主张必须标注【文献依据】【设计推论】【设计采用口径】【待查】之一，不得把推测写成事实。
- 不擅自引入新依赖、不提前建空目录、不覆盖美术原始资产；`public/assets/` 是运行资源，`art-source/` 是源文件，两者不混放。
- 每次改完必须 `npm run build`、`npm run lint` 通过，并能 `npm run dev` 实际走通受影响流程。

## 常用命令

```bash
npm run dev      # 本地开发 http://localhost:5173
npm run build    # tsc -b && vite build
npm run lint     # oxlint
```

调试网址参数：`?view=top|iso|court|front|side|plum`、`?day=40`、`?story=acts`、`?gale=0.9`。

## 提交规范

分支：`feat/xxx`、`fix/xxx`、`docs/xxx`、`refactor/xxx`、`style/xxx`、`chore/xxx`，从 `main` 拉出，经 Pull Request 合并；`main` 保持随时可运行。提交前缀用 `feat` / `fix` / `refactor` / `docs` / `style` / `test` / `chore`，一次提交对应一个明确目标。
