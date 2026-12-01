# SignatureTool · 极简电子签名工具

在浏览器中给 PDF 和 Word 文档添加图片签名。**上传 → 放置 → 下载**，无需安装，文件仅在本机处理。

![极简界面示意](docs/interface.png)

## 开始使用

1. 下载仓库中的 `SignatureTool.html`，用 Chrome 或 Edge 打开。
2. 选择 PDF / DOCX 文档和签名图片（PNG、JPG 或 WebP）。
3. 在预览中点击或框选位置，拖动移动签名，拖右下角调整大小。
4. 点击“下载已签文件”，得到 `_signed.pdf` 或 `_signed.docx`。原文件保持不变。

支持多页、多处签名；需要继续放置时点击“再添加一处”。撤销和删除按需显示。

## 功能

- 极简界面，笔迹参数默认折叠。
- 自动去白底、裁剪空白并校正笔迹；默认清晰度 100%、亮度 50%、对比度 100%。
- PDF 保留原页面并叠加签名；Word 保留正文和表格，签名随所在单元格和段落定位。
- 全部运行依赖已内嵌，可离线使用。不向服务器上传文件，不存储签名。
- 方向键微调位置；Shift 加方向键加速；Delete 删除；Ctrl / Command + Z 撤销；Esc 取消放置。

## 开发

```bash
npm ci --ignore-scripts
npm test
npm run build
```

`dist/` 为可部署的静态页面，`dist/core.js` 包含图像及坐标处理，`dist/app.js` 负责交互和导出。构建生成单文件 `SignatureTool.html`。

本地预览：

```bash
python -m http.server 8000 --directory dist
```

打开 http://localhost:8000。源码自带 `dist/vendor/`，资源已存在时也可直接执行构建脚本。

## 当前验证与限制

12 项自动检查覆盖图像处理、PDF 坐标、Word 相对锚点以及界面启动、放置、删除、撤销和继续添加流程。界面流程检查使用 DOM 测试桩；尚未完成真实浏览器端到端测试或原生 Microsoft Word 实测。

Word 预览受字体和分页影响，复杂排版建议先转为 PDF。图像校正是浏览器算法对 Word 参数的近似实现。页面刷新后会清空当前文档和签名，不自动填写日期。

本工具添加的是图片签名，不生成基于证书的数字签名。

## 第三方依赖

JSZip、PDF.js、pdf-lib 和 docx-preview 的版本与许可证见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。
