> **维护地址已变更。** [查看新版源码和文档](https://github.com/duyuuu2159/duyu-offline/blob/main/apps/topoquilt/README.zh-CN.md) · 本仓库保留原有版本与提交记录。

﻿# TopoQuilt · 等高线海报工作室

[English](README.md) · [手机界面](docs/mobile.png) · [MIT 许可](LICENSE)

把一张数字表变成等高线海报。点击山脊，就能查看穿过该点的横向剖面；满意后导出分层 SVG 或双倍分辨率 PNG。编辑器直接在本机运行，无需注册、上传文件或启动服务器。

![TopoQuilt 的烬火群岛示例、等高线图层和横向剖面](docs/studio.png)

**指定启动语言。** 向同学演示时，可让示例标题和等高线控件以中文打开。导入自己的项目后仍保留原始数据。 在浏览器地址栏给文件名加 `?lang=zh-CN`（例如 `topoquilt.html?lang=zh-CN`）或 `?lang=en`。不带参数时沿用原来的选择方式，打开后仍可切换。

## 做第一张海报

1. 保留同级的 `src/` 目录，用现代浏览器打开 [index.html](index.html)，首次打开会跟随浏览器首选语言，可在顶栏切换到中文或英文。也可以使用下文生成的单文件版。
2. 点「导入 CSV」并选择 [estuary.csv](examples/estuary.csv)。图中留白来自四个缺失样本。打开「等比例网格」，可取消默认的 16:9 拉伸。
3. 试试「潟湖」配色，把等值间距改成 `2`，再点击地图选取剖面行。缩放只影响预览，不影响导出尺寸。
4. 点「保存」下载 `.topoquilt.json`，其中包含数据、语言和样式。通过「打开项目」接着编辑，或试试 [赤铜山脊](examples/copper-fold.topoquilt.json)。刷新前请主动保存；撤销历史和缩放比例不保存在项目中。
5. 「导出」提供分组 SVG、双倍分辨率 PNG（默认 2016 × 1478）及数字 CSV。CSV 保留样本数值和缺失位置，不保留原文本排版或海报样式。

聚焦海报后，用方向键查看高度，按 **Enter** 选择剖面行。**Ctrl/Cmd+S** 保存，**Ctrl/Cmd+Z** 撤销，**Ctrl/Cmd+Shift+Z** 重做，**Esc** 关闭菜单。编辑器最多保留 36 步撤销历史。

## 数据约定

把下面的数据粘贴进「导入 CSV」，即可试画一张双峰图：

```csv
0,1,0,1,0
1,6,2,5,1
0,1,0,1,0
```

- 使用 UTF-8 编码和英文逗号，不加表头、引号。行列数各为 2–256，各行等长，文件不超过 2 MiB。数值范围 ±100,000,000，最多六位小数。空字段和 `NA` 都表示缺失。
- 左上角为 (0, 0)，X 向右、Y 向下。指针读数采用双线性插值。仅绘制四个顶点都有数值的网格单元，且至少要有一个完整单元。剖面使用原始样本，在空值处断开。
- 等比例网格要求 `(列数 − 1) / (行数 − 1)` 介于 0.5 和 3 之间，含端点。超出范围时使用 16:9 地形画幅。
- 间距必须为不超过 10⁹ 的正数，数据范围内最多 52 个等值层，绘图最多使用 260,000 条连接边。数据过密时，导入器尝试自动增大间距；如果仍然失败，请缩小网格。
- 本工具用于可视化，不带投影或真实地理坐标，不能替代测绘。内置两组地形均为程序生成的虚构样本。

## 命令行复现

仅开发和命令行渲染需要 Node.js 20 或更高版本。以下命令无需安装依赖：

```sh
npm test
npm run portable
node tools/render.cjs examples/copper-fold.topoquilt.json copper.svg
npm pack --offline
```

单文件版输出至 `dist/topoquilt.html`。也可用 `node tools/inline.cjs path/to/studio.html` 指定位置。命令行与浏览器共用同一套 SVG 渲染逻辑；不同设备的字体和 PNG 栅格化结果可能有差异。

[网格模块](src/grid.js) 用百万分之一为单位计算等值层。[等高线模块](src/contours.js) 使用行进方格法，根据相邻单元共享的边编号拼接轮廓。遇到有两种连法的单元时，通过行列式符号决定连通性；恰好相等时，两支在鞍点接触，但不会把对角的高值区错误合并。填色区域沿图框和缺失边界闭合，可编辑等高线则不附带这些边。[海报模块](src/poster.js) 负责 SVG 分组和稀疏标注。

### 可选的浏览器回归测试

[离线浏览器测试](tests/browser.cjs) 另需 Playwright Core 和本地 Chromium 系浏览器。下面以 PowerShell 为例，请把浏览器路径替换成本机的实际路径：

```powershell
npm.cmd install --no-save --ignore-scripts --no-package-lock playwright-core@1.66.1
npm.cmd run portable
$env:BROWSER_EXE = 'C:\path\to\chrome.exe'
$env:STUDIO_PATH = 'dist/topoquilt.html'
npm.cmd run test:browser
```

省略 `STUDIO_PATH` 即测试源码版。`QA_OUT` 默认为 `.qa/browser`，用于保存报告、截图和下载文件。测试覆盖离线请求、导出与重新打开、错误输入、键鼠交互，以及从 320 到 1440 像素的多种布局。

## 许可

[MIT](LICENSE)。示例数据和地形生成器均随仓库提供。
