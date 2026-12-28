# HFUT-3D 合肥工业大学三维校园导览与物理拆迁系统

面向合肥工业大学四个校区的交互式三维地图、第一人称校园漫游及实时刚体物理与建筑拆迁演示应用，采用零构建、原生 WebGL / Canvas 2D 与经典 UMD 脚本实现，兼容直接双击 `file://` 打开与本地 HTTP 服务。

## 支持校区

1. **屯溪路校区**（主教学楼、斛兵塘、产学研综合楼、图书馆、校史馆等）
2. **翡翠湖校区**（翡翠科教楼 A/B/C/D 座与连廊、图书馆、励人湖、体育馆等）
3. **宣城校区**（图书馆、景明湖栈桥、后山地形等）
4. **六安路校区**（历史平面图与原教学楼、娘娘池等）

## 运行方式

项目无需安装依赖或构建打包，所有本地脚本均为经典 UMD / IIFE 格式（无 ES Module、无本地 `fetch`）：

- **直接本地打开（`file://`）**：使用 Chrome、Edge 等现代浏览器直接打开 `HFUT-3D-9.html`。
- **本地 HTTP 服务**：在项目根目录启动任意静态服务器后访问 `http://127.0.0.1:8000/HFUT-3D-9.html`：
  ```bash
  # Python 3
  python -m http.server 8000

  # 或 Node.js (npx serve)
  npx --yes serve . -l 8000
  ```

## 系统架构

| 文件 | 职责说明 |
| --- | --- |
| `HFUT-3D-9.html` | 宿主应用：四校区地形与建筑几何生成、自定义 WebGL 渲染管线与 Canvas 2D 软件回退（`drawSoft` / `walkSoft`）、3D 总览与第一人称漫游引擎、步行掩码与净空索引、UI 交互与音频/HUD 桥接。 |
| `lib/cannon-es.umd.js` | 开源 3D 刚体物理引擎 `cannon-es` v0.20.0（UMD 封装，暴露全局 `window.CANNON`，Z-up 重力坐标系；含 CDN 回退）。 |
| `lib/campus-physics.js` | 物理子系统（`CampusPhysics.create`）：地形 `Heightfield`、建筑与树木静态碰撞体、动态刚体（炮弹/爆破弹/巨石/木箱/碎块）与粒子缓冲、玩家碰撞推箱与落脚高度查询（`resolvePlayerStep` / `supportZ`）。 |
| `lib/campus-destruction.js` | 建筑破坏与拆迁系统（`CampusDestruction.create`）：逐栋结构耐久度、实时弹痕焦化与裂缝形变、两阶段局部坍塌、材质匹配碎片刚体生成、链式碰撞伤害、镜头震动、Web Audio 合成音效与一键重建。 |

## 操作与物理拆迁快捷键

### 3D 总览模式
- **视角与导航**：左键拖动平移，滚轮缩放，右键拖动旋转/调整俯角；`2D`/`3D` 切换俯视平面图，`H` 切换分层设色地形图，`/` 搜索地点，`Home` 恢复全景，`Esc` 退出当前操作。
- **物理拆迁模式**：
  - `P` 或点击「拆迁」：开启 / 关闭三维物理拆迁模式
  - `1`–`4`：切换工具（`1` 铁球炮弹、`2` 爆破火箭、`3` 天降巨石、`4` 物理方块）
  - **左键点击**建筑或地面：发射武器或投放物理方块（按 3D 命中表面精确瞄准）
  - `X` 或点击「一键重建」：清空动态碎片并立即复原全部建筑

### 第一人称漫游模式
- **基础漫游**：`W`/`A`/`S`/`D` 或方向键移动，点击画面锁定鼠标转头（`Esc` 释放），`Shift` 快走，`Space` 跳跃，`E` 阅读建筑历史，`M` 切换地点/小地图，`G` 沿推荐路线漫游，`H` 查看前方地形剖面，`?` 查看操作说明。
- **物理拆迁与互动**：
  - `B` 或点击「拆迁模式」：开启 / 关闭第一人称拆迁模式
  - `1`–`4`：切换武器/方块（`1` 铁球、`2` 爆破弹、`3` 巨石、`4` 方块）
  - **左键** 或 `Q`：朝准星方向开火或投掷
  - `C`：在前方生成可推动、可攀爬的可碰撞木箱塔
  - `X` 或点击「重建」：清空碎片并一键重建所有建筑（若玩家正处于重建建筑内部，会自动移至附近安全空地）

## 语法校验命令

在项目根目录使用 Node.js 校验外部脚本与 `HFUT-3D-9.html` 内联 `<script>` 块：

```powershell
node --check lib/campus-physics.js
node --check lib/campus-destruction.js
node -e "const fs=require('fs'),vm=require('vm');const html=fs.readFileSync('HFUT-3D-9.html','utf8');const re=/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;let m,i=0;while((m=re.exec(html))){i++;new vm.Script(m[1],{filename:'HFUT-3D-9.html#script'+i});console.log('OK script#'+i+' bytes='+m[1].length)}"
```
