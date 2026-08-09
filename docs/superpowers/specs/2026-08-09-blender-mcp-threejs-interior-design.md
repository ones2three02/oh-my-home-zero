# Blender MCP + Three.js AI 室内设计系统

- 状态：已批准
- 日期：2026-08-09
- 第一阶段目标：由结构化 `house.json` 自动生成一个约 128㎡ 的三室两厅两卫住宅，并通过 Codex MCP、Blender 和 Three.js 打通完整链路

## 1. 背景

当前项目是一个 Vite + Three.js 的智能家居展示原型。`src/main.js` 在浏览器中直接实例化 `HouseModel`、`FurnitureFactory` 和设备交互模块；建筑、家具、房间中心点均以 JavaScript 坐标硬编码。项目尚无 Blender 建模、GLB 加载、JSON Schema 或 MCP Server。

第一阶段将把建筑与家具的来源改为 Blender 生成的标准 GLB，同时保留现有 Three.js 场景管理、相机控制和智能设备能力。户型图片自动识别属于第二阶段；第一阶段人工校准一份权威 `house.json`，先验证确定性建模链路。

## 2. 目标与非目标

### 2.1 目标

1. 使用 Blender 4.5 Python API（`bpy`）自动生成房间、墙体、地板、门、窗、材质和低模家具。
2. 提供本地 STDIO MCP Server，使 Codex 能修改户型配置、触发构建、导出 GLB 和渲染预览。
3. 所有项目配置与 MCP 工具输入输出均由 JSON Schema 2020-12 描述并校验。
4. 输出单文件标准 GLB、PNG 预览图、构建清单和日志。
5. Three.js 加载 GLB，支持旋转、缩放、对象点击、2D 俯视和房间导航。
6. 同一份有效 `house.json` 可重复构建，失败任务不会覆盖上一次成功产物。
7. 第一阶段交付约 128㎡、三室两厅两卫的工程原型。

### 2.2 非目标

1. 不实现户型图片自动识别和尺寸推断。
2. 不追求效果图级照片写实、光追或高精度商业家具资产。
3. 不实现多层住宅、弧形墙、楼梯、异形屋顶或建筑施工图。
4. 不提供远程公开 MCP 服务、用户账户、云端队列或多人协作。
5. 不删除现有智能设备功能。

## 3. 架构决策

采用 Schema-first 的无状态批处理架构：

```text
Codex
  -> STDIO MCP Server
  -> JSON Schema + 几何校验
  -> 项目级 house.json
  -> Blender 后台进程
  -> house.glb + preview.png + manifest.json + blender.log
  -> Three.js Viewer
```

### 3.1 采用该方案的原因

- `house.json` 是唯一业务事实来源，便于 AI Agent 修改、审计和重试。
- Blender 每次从空场景构建，不依赖界面状态或上一次运行残留。
- MCP Server 只负责验证、持久化和进程编排，不承载几何实现。
- GLB 是 Blender 与 Three.js 之间的稳定边界。
- 每一层可以独立测试和替换。

### 3.2 未采用方案

- 常驻 Blender 插件 + WebSocket：交互延迟低，但依赖界面状态、端口和重连，不适合第一阶段的确定性构建。
- 浏览器 Three.js 直接建模：改动小，但 Blender 无法成为模型源，GLB 输出与后续 Agent 扩展受限。

## 4. 项目结构

```text
oh-my-home/
├── schemas/
│   ├── house.schema.json
│   ├── material.schema.json
│   ├── furniture.schema.json
│   └── mcp-tools.schema.json
├── examples/
│   └── house-128/
│       ├── house.json
│       └── assets/
├── blender/
│   ├── build_house.py
│   ├── scene_builder.py
│   ├── coordinates.py
│   ├── validation.py
│   ├── geometry/
│   │   ├── rooms.py
│   │   ├── walls.py
│   │   ├── openings.py
│   │   └── floors.py
│   ├── materials/
│   ├── furniture/
│   └── exporters/
├── mcp-server/
│   ├── src/
│   │   ├── server.ts
│   │   ├── project-store.ts
│   │   ├── schema-validator.ts
│   │   ├── blender-runner.ts
│   │   └── tools/
│   ├── package.json
│   └── tsconfig.json
├── build/
├── public/models/
└── src/3d/
    ├── SceneManager.js
    ├── HouseLoader.js
    ├── InteractionManager.js
    ├── RoomNavigator.js
    └── SelectionHighlighter.js
```

## 5. 数据契约

### 5.1 基础约定

- 单位：米。
- 坐标系：右手坐标系，`Y` 向上，`X/Z` 为户型平面。
- 原点：户型外包围盒中心。
- 角度：度，进入 Blender 时统一转换为弧度。
- JSON Schema：Draft 2020-12，业务对象默认 `additionalProperties: false`。
- Blender 适配器将外部 Y-Up 坐标转换成 Blender Z-Up；GLB 导出后重新保持 Y-Up。

### 5.2 `house.json` 顶层结构

```json
{
  "schemaVersion": "1.0.0",
  "project": {
    "id": "house-128",
    "name": "128㎡三室两厅两卫",
    "expectedArea": 128
  },
  "units": "meters",
  "coordinateSystem": "Y_UP_RIGHT_HANDED",
  "defaults": {
    "wallHeight": 2.8,
    "wallThickness": 0.2,
    "doorHeight": 2.1
  },
  "materials": [],
  "rooms": [],
  "walls": [],
  "doors": [],
  "windows": [],
  "furniture": []
}
```

### 5.3 实体规则

- 所有实体必须拥有项目内唯一、稳定的字符串 `id`。
- 房间由不自交的闭合 `X/Z` 多边形、用途、名称和地面材质组成。
- 墙体由起点、终点、厚度、高度和内外属性组成。
- 门窗使用 `wallId + offset` 绑定墙体；`offset` 从墙体起点沿局部方向计算。
- 门包含宽、高、开启方向和铰链侧。
- 窗包含宽、高、窗台高度和玻璃材质。
- 家具使用 `catalogId + roomId + transform`，并可覆盖默认尺寸和材质。
- 纹理 URI 必须是对应项目 `assets/` 下的相对路径，解析后不得逃逸项目根目录。

### 5.4 校验层级

1. Schema 校验：类型、必填字段、枚举、数值范围和未知字段。
2. 引用校验：ID 唯一，门窗所属墙体、家具所属房间和材质引用存在。
3. 几何校验：房间多边形闭合且不自交；墙体长度有效；开口不越界、不重叠。
4. 场景校验：生成网格非空、法线有效、材质存在、对象命名唯一。
5. 产物校验：GLB 可解析，PNG 尺寸正确，manifest 与实际文件一致。

家具轻微越界、面积小幅偏差作为警告；墙体无效、开口越界、引用缺失和路径逃逸作为阻断错误。

## 6. MCP Server

### 6.1 技术边界

- TypeScript、Model Context Protocol TypeScript SDK v1.29、Zod。
- 传输方式为本地 STDIO，不监听网络端口。
- MCP 层不执行任意脚本，只能调用固定 Blender 入口和固定参数。
- 工具同时返回人类可读 `content` 与机器可读 `structuredContent`。

### 6.2 必需工具

| 工具 | 作用 | 主要结果 |
| --- | --- | --- |
| `create_room` | 创建一个房间多边形 | `roomId`、面积、警告 |
| `create_wall` | 创建墙段 | `wallId`、长度 |
| `create_door` | 在指定墙体创建门 | `doorId`、开口范围 |
| `create_window` | 在指定墙体创建窗 | `windowId`、开口范围 |
| `add_material` | 添加 PBR 材质配置 | `materialId` |
| `add_furniture` | 从目录添加低模家具 | `furnitureId`、房间 |
| `export_glb` | 完整重建并导出 GLB | GLB 路径、统计 |
| `render_preview` | 完整重建并渲染 PNG | PNG 路径、尺寸 |

### 6.3 编排工具

| 工具 | 作用 |
| --- | --- |
| `validate_house` | 执行 Schema、引用和几何校验，不启动 Blender |
| `build_house` | 一次生成 GLB、预览图、manifest 和日志 |
| `get_build_status` | 查询最近一次构建状态与产物路径 |

创建类工具遇到重复 ID 时返回冲突错误，不静默覆盖。所有配置写入采用同目录临时文件、校验和原子替换。每个项目同一时间只允许一个 Blender 构建任务。

### 6.4 返回格式

```json
{
  "ok": true,
  "projectId": "house-128",
  "entityId": "wall-living-west",
  "buildId": null,
  "warnings": [],
  "artifacts": []
}
```

错误返回稳定的错误码：`SCHEMA_INVALID`、`REFERENCE_INVALID`、`GEOMETRY_INVALID`、`RESOURCE_INVALID`、`BUILD_BUSY`、`BLENDER_FAILED`、`BUILD_TIMEOUT`、`EXPORT_INVALID`。

## 7. Blender 建模内核

### 7.1 运行方式

MCP Server 通过固定命令启动 Blender 后台任务：使用 factory-startup、background 模式和唯一 Python 入口。输入、输出目录、构建 ID 作为受控参数传入。每次任务创建全新场景。

### 7.2 场景分层

- `HouseRoot`
- `Architecture`
- `Rooms`
- `Walls`
- `Doors`
- `Windows`
- `Furniture`
- `Lights`

对象命名采用 `<entityType>__<entityId>`。对象写入 `entityId`、`entityType`、`roomId` 和显示名称等自定义属性，glTF exporter 将其保存为 extras。

### 7.3 几何策略

- 地板：对房间多边形进行三角化并赋予单独材质。
- 墙体：沿墙段方向生成长方体网格。
- 开口：将墙体拆分为开口左段、右段和顶部段，不使用第一阶段不必要的布尔运算。
- 门：生成门框、门板和简单把手；开启角度来自配置。
- 窗：生成窗框、横竖框和半透明玻璃。
- 家具：使用参数化低模目录，以基本网格组合生成。
- 材质：使用 Principled BSDF，支持基础色、粗糙度、金属度、透明度和可选纹理。
- 顶棚：第一阶段不生成封闭顶棚，保证轴测和房间导航能看见室内。

### 7.4 导出和预览

- GLB 单文件导出，只包含 `HouseRoot` 下的可见对象。
- 导出前应用变换并验证对象数量、包围盒和材质槽。
- 预览采用 1280×720 轴测相机、适配模型包围盒的灯光和快速渲染引擎。
- 构建输出先写入 staging 目录，全部验证成功后才更新 `latest` 指针。

```text
build/house-128/<build-id>/
├── house.glb
├── preview.png
├── manifest.json
└── blender.log
```

## 8. Three.js 展示层

### 8.1 模块职责

- `SceneManager`：保留渲染器、OrbitControls、灯光、相机动画和窗口缩放。
- `HouseLoader`：使用 `GLTFLoader` 加载 GLB，验证场景、计算包围盒、居中并适配相机。
- `InteractionManager`：对带 extras 的建筑、门窗和家具执行 Raycaster 点击检测。
- `RoomNavigator`：按 `roomId` 汇总对象包围盒并平滑移动相机。
- `SelectionHighlighter`：高亮选中对象并恢复上一次材质状态。

### 8.2 用户能力

- 轴测全屋视图。
- 2D 俯视图。
- 房间聚焦视图。
- 鼠标、触控板和触摸旋转缩放。
- 点击房间、门窗或家具查看名称、类型和尺寸。
- 重置视角、加载进度、失败重试和清晰错误提示。

现有智能设备和热点继续作为独立覆盖层存在。`Dashboard` 中重复的房间中心点改为读取 GLB extras 或加载后的房间包围盒。新 GLB 路径通过验证后再从 `main.js` 移除旧 `HouseModel` 和 `FurnitureFactory` 启动逻辑；只有确认无调用方后才删除遗留实现。

## 9. 错误处理与安全

- Schema 或几何错误在启动 Blender 前返回。
- Blender 使用明确超时；超时后终止该子进程并保留日志。
- 非零退出码、缺失产物和不可解析 GLB 均视为失败。
- 失败构建保留诊断文件，但不覆盖 `latest` 成功产物。
- MCP 参数不能指定任意可执行文件、任意 Python 源码或项目外输出路径。
- 所有文件路径经规范化后必须仍位于允许的项目根目录中。
- 日志过滤环境变量、令牌和用户目录中的无关信息。
- MCP Server 的 stdout 仅输出协议消息，诊断日志写入 stderr 或文件。

## 10. 测试策略

### 10.1 单元测试

- 有效和无效 Schema fixtures。
- 坐标系 Y-Up/Z-Up 双向转换。
- 墙体长度、开口范围、开口重叠和房间多边形校验。
- 项目路径限制与原子写入。
- GLB extras 到 Three.js `userData` 的解析。

### 10.2 集成测试

- 使用 Blender 后台模式构建最小单房间 fixture。
- 构建 128㎡示例并验证实体数量、面积、包围盒和产物。
- 启动 STDIO MCP Server，依次调用全部工具。
- 模拟重复 ID、非法墙体引用、构建超时和导出失败。
- 解析导出的 GLB，确认场景、网格、材质和 extras。

### 10.3 端到端与视觉检查

- Vite 生产构建通过。
- 浏览器加载 `house.glb`，完成旋转、缩放、点击和房间切换。
- 在 1440×900 桌面视口和 390×844 移动视口截图检查。
- 确认加载态、错误态、重试和重置相机可用。
- 确认智能设备覆盖层不被 GLB 交互破坏。

## 11. 第一阶段验收标准

1. `house-128` 计算面积与 128㎡ 的偏差不超过 2%。
2. 模型包含 3 个卧室、独立客厅和餐厅、2 个卫生间、厨房、玄关和阳台。
3. 模型包含有效墙体、地板、室内门、外窗、基础材质和低模家具。
4. 八个用户指定 MCP 工具及三个编排工具都能被 Codex 枚举和调用。
5. `build_house` 从有效 JSON 生成可解析的 `house.glb`、1280×720 `preview.png`、manifest 和日志。
6. 无效输入在启动 Blender 前返回精确错误码和实体 ID。
7. 同一项目构建失败后，上一次成功 GLB 仍可加载。
8. GLB 不超过 20 MB，总三角面不超过 150,000。
9. 本地文件响应完成后，Three.js 在 2 秒内显示模型首帧。
10. 桌面端与移动端均可旋转、缩放、点击和进入房间视图。
11. Vite 构建、单元测试、MCP 集成测试、Blender 集成测试和浏览器端到端测试全部通过。

## 12. 实施顺序

1. 建立 Git 基线、依赖和目录边界。
2. 实现 JSON Schema、fixtures 和纯逻辑校验器。
3. 编写并验证 128㎡权威 `house.json`。
4. 实现 Blender 坐标、房间、墙体、开口、材质和家具模块。
5. 实现 GLB 导出、预览和构建 manifest。
6. 实现 MCP Server、事务写入和 Blender runner。
7. 接入 Codex 本地 MCP 配置并验证全部工具。
8. 将 Three.js 建筑来源迁移到 GLB，扩展交互和房间导航。
9. 完成自动化测试、桌面/移动视觉检查和验收报告。

## 13. 风险与缓解

| 风险 | 缓解措施 |
| --- | --- |
| 户型图尺寸不完整 | 第一阶段以人工校准 `house.json` 为权威输入，并计算总面积验证 |
| Blender 开口布尔失败 | 使用墙段拆分，不依赖布尔修改器 |
| Blender 与 Three.js 坐标错位 | 所有转换集中在 `coordinates.py`，使用往返单元测试 |
| MCP 调用导致配置损坏 | 临时文件、双重校验、原子替换和稳定 ID |
| 构建超时或崩溃 | 子进程超时、完整日志、staging 目录和成功产物保护 |
| GLB 过大 | 低模家具、纹理尺寸限制、三角面与文件体积验收门槛 |
| 新模型破坏现有设备交互 | 建筑迁移与设备覆盖层解耦，加入浏览器回归测试 |

## 14. 后续阶段

第二阶段在不改变 `house.json` 契约的前提下增加户型图片解析：图像预处理、墙线与符号检测、比例尺推断、置信度标注、人工纠错界面和最终 Schema 校验。图片解析只负责产生候选 `house.json`，后续 Blender、MCP、GLB 和 Three.js 链路保持不变。
