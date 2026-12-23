<div align="center">

<img src="./public/assets/art/title-kv.webp" alt="明日方舟：灰烬回响 Hero Banner" width="100%" />

# 明日方舟：灰烬回响 · Ashes of Resonance

**以塔露拉（Talulah）为主角的 Hades × 明日方舟 2.5D 声波共振动作潜行 Roguelike**

[![在线试玩](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E8%AF%95%E7%8E%A9-GitHub%20Pages-f59e0b?style=for-the-badge)](https://lihan0421.github.io/phase-echo/)
[![Spine 3.8.99](https://img.shields.io/badge/Spine-3.8.99%20%C3%97%209%20Models-e11d48?style=for-the-badge)](#官方-spine-战斗模型)
[![Tests](https://img.shields.io/badge/Vitest-19%2F19%20Passing-22c55e?style=for-the-badge)](#本地开发)
[![PWA](https://img.shields.io/badge/iOS%20%26%20macOS-Offline%20PWA-38bdf8?style=for-the-badge)](#跨端游玩)
[![Zero Deps](https://img.shields.io/badge/Runtime%20Deps-Zero-a78bfa?style=for-the-badge)](#技术栈)

### [▶ 立即在线游玩 · https://lihan0421.github.io/phase-echo/](https://lihan0421.github.io/phase-echo/)

<sub>iOS Safari 点击「添加到主屏幕」即可全屏离线畅玩 · macOS / 桌面浏览器开箱即用</sub>

</div>

---

## 实机画面展示

| 终局首领战 · `JT8-15` 核心城「不死的黑蛇」 | 战术潜行 · `JT8-1` 乌萨斯雪原实机战斗 |
| :---: | :---: |
| <img src="./docs/screenshots/boss-black-snake.png" alt="JT8-15 不死的黑蛇 Boss 战" width="100%" /> | <img src="./docs/screenshots/gameplay-tundra.png" alt="JT8-1 乌萨斯雪原战斗" width="100%" /> |
| 浮空断崖哥特扶壁、红金帝王地毯、动态火焰火盆、双阶段 Boss 血条与官方三技能图标 | 乌萨斯雪原部署格、剑气弹幕、官方塔露拉与盾卫 Spine 3.8.99 模型 |

---

## 核心特色

### Hades × 明日方舟 2.5D 建筑级场景
- **五大主题生态**：`tundra`（乌萨斯雪原）、`chernobog`（切尔诺伯格废墟）、`sarkaz`（萨卡兹赤炉熔岩）、`glacier`（极光冰渊）、`citadel`（核心城指挥塔）。
- **浮空断崖与立体墙体**：外圈深渊环境叙事（熔岩河、极光带、废墟钢梁、哥特扶壁）、58px 南侧立体崖壁、厚重 2.5D 墙体与四角立柱、斜向投影、摇曳旗帜、钢箱与通风格栅。
- **动态光影氛围**：燃烧源石火盆触发 `lighter` 加法动态光源，叠加斜向体积光束与主题粒子天气，同时保留鲜明的明日方舟部署格与战术导引标识。

### 官方 Spine 战斗模型
内置 **9 个官方 Spine 3.8.99 模型**（经 `.skel` 二进制骨骼校验朝向与动画名），支持按需懒加载与 Boss 双阶段动作切换：

| 类别 | 单位 | 核心机制 |
| --- | --- | --- |
| **主角** | **塔露拉 (`talulah`)** | 炽炎(`+`)/黑焰(`−`)双相波、焰步闪避、3 大官方主动技能 |
| **常规敌人** | **乌萨斯盾卫 (`stalker`)** | 扇形视野锥巡逻、警戒值渐涨、近战前摇闪避窗口 |
| **常规敌人** | **帝国炮术师 (`resonator`)** | 周期咏唱金色法术波，可被塔露拉同相/反相干涉利用 |
| **常规敌人** | **帝国利刃 (`lurker`)** | 沉睡潜伏，受声波或近身惊醒后高速追猎 |
| **常规敌人** | **源石猎犬 (`hound`)** | 高机动追击与更大视野角度 |
| **常规敌人** | **乌萨斯狙击手 (`sniper`)** | 扇形锁定后拉出红线激光射出高速弩箭 |
| **常规敌人** | **帝国无人机 (`drone`)** | 无视墙体巡航、金光雷达锥扫描与空袭预警圈 |
| **双阶段首领** | **爱国者 (`boss_patriot`)** | `JT8-9` · 绕柱 A\* 追击、撼地波、二阶段 **3 矛扇形掷矛** |
| **最终首领** | **“不死的黑蛇” (`boss_snake`)** | `JT8-15` · 交替释放可被干涉劫持的 `+`/`−` 炎波、火柱与二阶段 **十字火线** |

### 声波共振与战术潜行 AI
- **双相干涉物理**：同相叠加引发**焚烬爆发**（碎晶、开闸、激活节点、震晕敌人、重创 Boss）；反相抵消展开**寂灭盲区**（屏蔽听觉、大幅减速并触发动态低通滤波音效）。
- **网格 A\* 寻路与防卡死**：8 方向防切角 + 视线拉直平滑路径，晶簇碎裂或闸门开启后实时重建导航网格，配合敌方分离向量与卡死脱困。
- **公平的潜行与战斗反馈**：真实扇形视野锥、`awareness` 警戒值圆环、隔墙听觉判定（直通视线或短绕门距离）、`patrol → investigate → search → chase → windup` 完整状态机与最后目击位置（LKP）标记。

### RPG 成长、天赋树与三大官方技能
- **等级与三系 12 节点天赋树**：通关获取 `EXP` 与 **源石碎片**，在 **炽焰 / 潜影 / 德拉克** 三条分支中自由加点（生命值 3 → 5、焰步留反相信标、灰烬涅槃复活等终极天赋），支持 100% 免费无损重置。
- **塔露拉三大官方主动技能**（PRTS 官方图标）：
  - **`[1]` 照霎白夜**：瞬发正相(`+`)与延迟反相(`−`)双波，一键编织「寂灭盲区」
  - **`[2]` 阂断骤雪**：鼠标指针瞄准（触屏智能辅助）穿透剑气，碎晶、开闸、激活节点并重创 Boss
  - **`[3]` 日冕重烈**：满 100 SP 释放 3–4 环连续焚烬爆发奥义

### 战役与无尽 Roguelike
- **15 关主线战役（`JT8-1 ~ JT8-15`）**：横跨 5 幕地图与 4 种目标（突围撤离 `ESCAPE`、共鸣节点激活 `NODE`、限时坚守 `SURVIVE`、双阶段首领战 `BOSS`）。
- **无尽模式「集成战略 · 黑蛇回廊」**：程序化生成五大生态随机楼层，混入全部 6 种常规敌人与多种目标，**每 5 层（`IS-5`, `IS-10`, `IS-15`…）开启 Boss 竞技场**，每层可带走 12 件源石收藏品之一。
- **视听与剧情**：17 段视觉小说剧情、43 段中文配音、4 首无缝循环 BGM 及实时静音低通滤波。

---

## 跨端游玩

| 平台 | 操作 |
| --- | --- |
| **Mac / 键鼠** | `WASD` 移动 · `Shift` 静步 · `Space` `+炽炎` · `F` / 右键 `−黑焰` · `C` 焰步闪避 · `1/2/3` 主动技能 · 左键拖曳慢动作投掷炎晶信标 · `R` 切相 |
| **iPhone / 触屏** | 左半屏虚拟摇杆 · 右侧官方技能图标直放 · 右下角 `+` / `−` / `焰步` / `炎晶`（按住拖曳瞄准） |

> 离线安装：iPhone Safari 打开 **[在线地址](https://lihan0421.github.io/phase-echo/)** → 分享 →「添加到主屏幕」，内置 Service Worker 缓存（`phase-echo-v7`）支持离线全屏游玩。

---

## 技术栈

- **零运行时依赖**：TypeScript + Vite + HTML5 Canvas 2D + Web Audio API + Esoteric Software Spine 3.8 Canvas runtime
- **工程化与 CI**：GitHub Actions 自动运行 `typecheck`、`vitest` 与生产构建并部署至 GitHub Pages

## 本地开发

```bash
npm install
npm run dev        # 启动本地开发服务
npm run typecheck  # TypeScript 类型检查
npm test           # Vitest 单元测试（19/19 通过）
npm run build      # 生产构建（输出至 dist/，约 12 MB）
```

---

> **声明**：非商业同人致敬作品。立绘、技能图标与 Spine 战斗模型源自《明日方舟》PRTS Wiki 与开源模型整理仓库，仅用于个人学习与致敬展示。
