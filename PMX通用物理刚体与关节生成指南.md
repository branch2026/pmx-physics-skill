# PMX 通用物理刚体与关节生成指南

**面向 MMD 模型制作者与能操作本地文件的 AI 助手**　｜　中文独立版 1.0　｜　附完整 Node.js 源码

把这份 Markdown 和待处理的 PMX 交给新窗口，即可从零开始。需要材质完整的成品时，请把贴图按原目录结构一起提供。文末附有单文件程序，提取后可以离线使用。无需聊天历史、专用技能、特定角色模型或第三方 npm 包。

**目标**是让头发、裙摆、飘带、项链、耳饰等部件随着动作产生惯性、回摆和有选择的碰撞。程序读取现有骨骼与蒙皮权重，为身体生成随动碰撞体，为次级骨链生成动态刚体和弹簧关节，另存为新 PMX。它提供可审查的初稿。成品的穿模、跟随感和停止后的余摆需要用实际动作判断。

| 使用场景 | 阅读顺序 |
| --- | --- |
| 把文档交给新对话 | [复制任务说明](#prompt) → 同时提供模型和需要处理的部位 |
| 自己在电脑上跑一遍 | [适用条件](#scope) → [提取程序与运行](#run) → [审查骨骼](#bones) → [验证与交付](#test) |
| 改善摆动效果 | [运动原理](#principle) → [形状与位置](#fit) → [碰撞](#mask) → [关节与调参](#tune) |
| 做自己的生成器 | [PMX 文件布局](#format) → [实测与对照](#case) → [资料出处](#refs) → [完整源码](#code) |
| 模型表现异常 | [故障排查与验收单](#faq) |

<a id="prompt"></a>

## 01　可直接发给新窗口的任务说明

复制下面一段。方括号内按需替换。保留默认值也能表达基本需求。

```text
请阅读附件《PMX 通用物理刚体与关节生成指南》，使用其中的原理和附录程序，
对我提供的原版 PMX 制作一份可在 MMD 中使用的物理版。

输入模型：[所附 PMX 或模型文件夹路径]
制作范围：[默认包括头发、裙摆、飘带、腰带、吊坠、耳饰。其他部位仅按明确要求添加]
摆动偏好：[自然、适中，快速动作后能收住]
测试动作：[有 VMD 时优先使用，没有时用静止、转头、转身、抬腿、急停进行检查]
交付要求：[新建目录，保留相对贴图路径，输出物理版 PMX、贴图、计划 JSON 和检查报告]

1. 确认目标文件。若有多份可能的原版且无法区分，先列出候选让我指定。
   使用工作副本。不要覆盖输入、旧版或旧报告。不要擅自修改骨骼、权重、IK、材质或表情。
2. 从本指南最后的完整代码块提取 pmx-rig.cjs。先检查脚本和运行环境，再执行 inspect。
   如果当前对话没有文件访问或执行能力，明确说明，并给出可在本地执行的步骤。
3. 核对版本、现有刚体和关节、软体、冲量表情、骨骼父子关系、权重覆盖、材质与模型尺度。
   已有物理时停止自动写入，说明保留旧物理需要另做的索引和连接审查。
4. 按制作范围显式填写 rules.json 的 only，核对动态骨与锚点。结合名称、父骨、
   所属材质、位置和权重纠正误判。没有独立骨骼的部件列为未覆盖。
5. 执行 plan，审查警告、形状、关节、碰撞组和初始穿插。检查通过后执行 apply。
   收集贴图，执行 verify。保存计划文件。需要修改时从原版生成新编号版本。
6. 有 MMD 或 Blender + MMD Tools 时做实际动作检查，记录环境、动作和结果。
   把文件结构已验证、实际跑过的动作、尚未验证的观感分开报告。不要编造测试。
7. 交付可用文件和简短报告，列出覆盖部位、数量、跟随/动态类型、漏项、缺图、
   手工调整和已知限制。需要压缩时，只收录本次输出及允许分享的资源。
```

**给接手者的判断原则**　先确认模型本身提供了什么，再选择物理方案。附录的模型名称、示例索引、半径和阻尼用于讲解。处理新文件时要重新读取和计算。

<a id="scope"></a>

## 02　先判断这份 PMX 能否直接处理

| 检查项 | 适合自动生成的情况 | 遇到其他情况怎么做 |
| --- | --- | --- |
| 文件格式 | 标准 PMX 2.0，或带空软体计数的 PMX 2.1 | PMD、VRM、FBX 等需要先在合适的软件中完成转换并检查骨骼。改扩展名不能转换格式。 |
| 现有物理 | 刚体数和关节数均为零，没有实际冲量表情条目 | 保留已有成品，优先找无物理原版。已有物理的合并流程见第九节。 |
| 模型姿态 | 大体沿 Y 轴直立的单一人形角色，比例正常 | 趴卧、巨型道具、多个角色共用文件会干扰高度估计。先人工确定尺度和碰撞体。 |
| 可摆动部位 | 有独立骨链，能在编辑器里单独转动，并带动对应网格 | 整片裙摆只绑定腿骨时，需要另行分骨和刷权重。只加刚体无法让该网格独立摆动。 |
| 骨骼结构 | 可以辨识身体、控制骨、真实变形骨和链根 | 重名、分叉、共用驱动、追加变形、物理后变形要逐项查清。 |
| 模型来源 | 自己拥有或有权处理和使用的资源 | 分享指南可以只发这份 MD。另行公开模型、贴图、动作前检查各自使用说明。 |

### 程序覆盖到哪里

- 自动配置使用**球和胶囊**、模式 0 和 1、类型 0 弹簧六自由度关节。生成树状链，一根动态骨配一条连向直接父骨的关节。
- 支持单束和多束头发、多条独立裙链，以及小型饰物。可以通过 JSON 手工指定非标准骨名、排除某些骨或单独处理一个类别。
- 不自动创建新骨、改权重、改 IK、建立裙摆横向网格、制作布料软体，也不合并既有物理。宽裙、开叉长裙、外套下摆、双端固定链条等通常还需专门设计。
- 名称匹配只负责初筛。即使 `warnings` 为空，也需要核对真实网格影响范围。验证通过说明文件和本方案的连接规则符合预期，最终动作仍须播放检查。

<a id="run"></a>

## 03　从一份 Markdown 到第一份物理版

### 3.1 准备目录和工具

用支持 UTF-8 的文本编辑器打开 Markdown。准备 Node.js，建议使用 22 或 24 系列，本指南的命令用 Node.js 24 测试。读写只使用内置模块。检查形状可用 PMXEditor，动作验收优先使用目标版本的 MMD，Blender 安装 MMD Tools 后也可作辅助验证。

```text
PMX实验/
├─ guide.md                本文，下载后可重命名
├─ pmx-rig.cjs             从附录提取，或使用配套同名文件
├─ original/
│  ├─ model.pmx            原始模型的副本
│  └─ textures/            保留原始贴图目录，实际名称以模型为准
├─ review/                 检查结果和生成计划
└─ v01/                    本轮新成品
```

### 3.2 提取脚本

**方法一**　到[附录](#code)，复制最后一个完整 JavaScript 代码块的内容，去掉围栏，保存成 UTF-8 编码的 `pmx-rig.cjs`。已拿到同名配套脚本可跳过提取。

**方法二**　在 Windows PowerShell 中进入上述工作目录，把本文副本命名为 `guide.md`，运行以下命令。它只提取源码并检查语法。实际处理模型用下一节命令。

```powershell
$md = Get-Content -LiteralPath .\guide.md -Raw -Encoding UTF8
$match = [regex]::Match($md, '(?ms)^```javascript\r?\n(.*?)(?=^```[ \t]*\r?$)')
if (-not $match.Success) { throw "没有找到完整的 JavaScript 附录" }
if (Test-Path -LiteralPath .\pmx-rig.cjs) { throw "脚本文件已存在，请检查后直接使用" }
[IO.File]::WriteAllText((Join-Path $PWD 'pmx-rig.cjs'), $match.Groups[1].Value, [Text.UTF8Encoding]::new($false))
node --version
node --check .\pmx-rig.cjs
```

### 3.3 检查并生成计划

以下命令使用 PowerShell。将 `model.pmx` 换成真实文件名。路径有空格或日文时保留引号。每次测试用新的 `review` 和 `v01` 目录名，逐段执行，出现报错先排查再继续。

```powershell
New-Item -ItemType Directory -Path .\review, .\v01 -ErrorAction Stop
$src = '.\original\model.pmx'
$dst = '.\v01\model_物理版.pmx'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
node .\pmx-rig.cjs inspect $src | Set-Content -LiteralPath .\review\inspect.json -Encoding UTF8
```

先打开 `inspect.json`。核对 `version`、`existingRigids`、`existingJoints`、`tailBytes`、`impulseMorphs`、`height` 和 `bones`。`tailBytes` 表示关节区之后还有多少字节，2.0 应为 0，2.1 在这里只接受四个表示空计数的零字节。再把下面的 JSON 保存为 `review/rules.json`。

```json
{
  "only": ["hair", "skirt", "ribbon", "pendant", "earring"],
  "body": {},
  "dynamic": {},
  "omit": []
}
```

```powershell
node .\pmx-rig.cjs plan $src .\review\plan.json .\review\rules.json
```

**在这里审查一次。** 检查 `body` 映射、`dynamicByKind` 数量、`warnings`、`rigids` 和 `joints`。看第四至第八节决定要修正什么。修改规则后用全新文件名重新执行 `plan`。直接精调数值时复制 `plan.json` 并编辑副本，保留 `sourceSha256`。此时原 PMX 还没有任何改动。

### 3.4 写入、带上贴图、复核

```powershell
node .\pmx-rig.cjs apply $src .\review\plan.json $dst
node .\pmx-rig.cjs copy-textures $src $dst
node .\pmx-rig.cjs verify $src $dst
```

| 结果字段 | 怎样判断 |
| --- | --- |
| `unchangedModelData` | 应为 `true`。比较物理区以前及以后的数据，允许必要的刚体索引宽度扩展。 |
| `rigids / joints` | 与审核后的计划数量相同。动态数应等于关节数，跟随型数量为二者之差。 |
| `copied / missing / needsReview / collisions` | 依次为已复制、源文件缺失、路径需手查、同名内容冲突。后面三项应逐条解决。 |
| `missingTextures` | 希望为空列表。它按相对路径检查文件是否存在。文件内容是否相符还要看上一步冲突和实际显示。 |

程序对新计划和新 PMX 使用排他创建。贴图复制以源和目标 PMX 的父目录为起点，保留子目录，跳过绝对路径、上级路径及检测到的链接。建议用普通的新目录。纹理表外的特效、外部着色器、说明文件需要另行核对。只打包 `v01` 和必要报告，不要把原模型副本、其他版本或无关个人路径一起打包。

<a id="bones"></a>

## 04　从陌生模型中选出正确的骨骼

### 4.1 用五个证据确认一条链

| 证据 | 在 `inspect.json` 看什么 | 判断方法 |
| --- | --- | --- |
| 名称 | `name / english / candidate` | 比较日文、中文、英文和前缀。`candidate` 表示名称猜测，未经过最终筛选。 |
| 父子 | `index / parent / children / tail` | 沿 `parent` 向上找固定端。`tail` 为整数时指向另一骨，为三维向量时表示相对偏移。显示尾端和真实子骨可能不同。 |
| 蒙皮 | `weightedVertices / materials` | 统计权重 ≥ 0.12 的记录，材质编号对应顶层 `materials` 表。确认发骨主要影响头发，裙骨主要影响服装。 |
| 位置 | `position / bounds` | 看骨根及加权顶点包围盒是否位于预期部位。发饰靠近头部、耳饰在脸侧、裙片在腰以下都是有用线索。 |
| 控制关系 | `ikInvolved / flags / inherit` | 跳过 IK 控制、目标和链节。检查追加旋转或位移、物理后变形和其他控制层。 |

`weightedVertices = 0` 可能表示完全没有蒙皮，也可能表示只有低于门限的权重。中间传递骨即使没有直接权重，也可能带动下游网格。判断不清时在编辑器中单独小角度旋转该骨，检查真正跟随移动的区域，然后恢复初始姿势。

**按链判断固定端。** 例如 `頭 → 髪親 → 前髪01 → 前髪02 → 前髪03 → end`。一般让頭和髪親随动作，01–03 摆动，末端显示骨排除。若 01 的顶点覆盖整片头皮，则先让 01 作固定端，从 02 加动态。若名字带 `tip` 的骨确实控制发梢，检查后可以手动加入。

**按结构判断裙片。** 先沿腰一周把骨链分为前、后、左、右，再看每条纵向链有多少段。短裙一节长裙四节完全可以共存。取裙角与最近大腿骨的位置关系，确认正在调的是哪一面。程序只建立纵向连接。相邻裙条分离明显时，可先缩小根部限角、减少不同链的参数突变。需要横向关节时另做闭环稳定性验证。

### 4.2 规则文件如何纠正自动识别

假设某个教学模型的头骨为 12，左右大腿为 20、26，两根名为 `ACC_01`、`ACC_02` 的耳坠骨为 83、84，85 是显示尾骨，108 是误匹配的发控骨。下面演示字段写法。**所有数字都要换成本次检查得到的零基骨骼索引。**

```json
{
  "only": ["hair", "skirt", "earring"],
  "body": {"head": 12, "thighL": 20, "thighR": 26},
  "dynamic": {"83": "earring", "84": "earring"},
  "omit": [85, 108]
}
```

| 字段 | 含义 | 容易混淆的地方 |
| --- | --- | --- |
| `only` | 允许的动态类别，至少选一项 | 未提供该字段时程序尝试全部六类，包含可选的胸部辅助骨。只想做发裙就填 `["hair","skirt"]`。身体碰撞体仍会建立。 |
| `body` | 角色部位到骨骼编号的映射。值为 `null` 可禁用该角色映射 | `body.chest` 代表上半身第二节躯干。动态类别 `chest` 单指独立辅助骨。 |
| `dynamic` | 指定骨骼的动态类别，键为十进制索引字符串 | 它会补充或纠正自动识别，其他同类仍可入选。不会绕过 IK 排除或 `only`。 |
| `omit` | 从动态候选中排除这些骨 | 被排除的父骨仍可能用作跟随型锚点。希望整链停用时将后续各节一起排除。 |

身体角色名区分大小写。中线可用 `pelvis, torso, chest, upperChest, neck, head`。两侧可用 `thigh, knee, ankle, toe, shoulder, arm, elbow, wrist, finger` 各加 `L` 或 `R`。例如 `ankleL` 指角色自身的左踝。识别时会做全半角归一、转小写及去空格和部分连接符。存在同名候选时按编号指定。

### 4.3 审查计划的最小步骤

1. 先看 `dynamicByKind`。明明有长发而 `hair = 0`，先检查名称和门限。若选到了 `Hair_CTRL`、`Skirt_IK` 或整片头皮控制骨，把它们排除。
2. 从 `rigids` 找到一条代表链，逐段按 `bone` 回到原骨。检查从固定端到末端的父子关系。`joints[].a`、`joints[].b` 指向的是刚体数组下标。不能在它们里填入原骨编号。
3. 确认 `mode = 0` 的身体或锚点先于子刚体出现。没有合适父刚体时，脚本在首个子骨起点放置半径 `0.005H` 的小球，绑定到父骨，掩码为零。多个子链可以共享该父刚体。
4. 同类子骨有多个时，程序选索引顺序第一个长度足够的候选并发出提示。检查它是否代表主轴。需要时手改刚体的中心、朝向和高度，并同步关节朝向。父骨缺失或有效长度 ≤ `0.001H` 的动态段会被跳过，后代可能改从锚点开始。
5. 小幅调整 `mass`、`linear`、`angular`、`angleMin`、`angleMax`、`angleSpring`、`mask` 等数值可以直接编辑计划副本。请勿随意排序、删除单个刚体，数组位置的改变会影响所有引用。

<a id="principle"></a>

## 05　物理运动怎样传给网格

```text
VMD 动作 / 姿势 / IK
       ↓
头、腰、腿等动画骨 ──→ 跟随型碰撞体 ──→ 接触时施加冲量
       ↓                                      ↓
跟随型链根 ──关节── 动态第 1 段 ──关节── 动态第 2 段
                         ↓                    ↓
                      变形骨 1             变形骨 2
                         └────── 原有权重 ──────┘
                                    ↓
                                可见的网格
```

| 模式 | 驱动方向 | 使用场景 |
| --- | --- | --- |
| 0 · 骨骼跟随 | 骨骼决定刚体位姿 | 身体、鞋、根部锚点。脚本质量设 0，随骨骼移动。 |
| 1 · 物理解算 | 解算出的刚体变换传给绑定骨骼 | 需要滞后、重力下垂和回摆的链节。 |
| 2 · 物理加骨位置对齐 | 综合物理解算和骨位置对齐 | 可另行用于特定绑定方式。附录程序只验证模式 0、1 的树状链。 |

人物转头时，根部已移动，发梢由于惯性仍趋向原来的运动状态。关节维持连接并施加回正作用，阻尼耗散运动，头或肩的碰撞体又能限制发束穿过身体。多段骨的转动会沿链累积，所以最后一节自身转角小也可能出现较大位移。

用普通线性蒙皮作解释，顶点的变形位置可近似写成 `p′ = Σ wᵢ Mᵢ Bᵢ⁻¹ p`。`Bᵢ` 是绑定姿势，`Mᵢ` 是当前骨骼变换，`wᵢ` 是绑定权重。刚体经骨骼改变 `Mᵢ`，网格仍由原权重形成过渡。SDEF、QDEF 有各自的插值方式，此式只用来说明作用路径。

因此，**添加刚体可以改变播放时的姿势，同时保留原始骨骼与权重数据**。如果某片衣料全部绑定在腿骨上，又没有独立衣料骨骼，新增一个与裙片无绑定关系的刚体只能参与碰撞。要让网格产生独立摆动，还需建立能驱动相应顶点的骨骼和权重。

<a id="fit"></a>

## 06　怎样计算形状、中心、方向和半径

### 6.1 统一尺度

令全模型顶点的纵坐标集合为 Y。高度估计 `H = Q0.995(Y) − Q0.005(Y)`，其中 `Qp` 是升序排列后第 `floor((n−1)p)` 项，下标从 0 起算。用分位数降低少量离群点的影响。检查 H 是否接近脚底至头顶的高度。若大量顶点来自长武器、地台或翅膀，应以角色本体重新估计并调整计划。

| 形状 | 写入的 XYZ 尺寸 | 优先考虑的场景 | 常见偏差 |
| --- | --- | --- | --- |
| 球，代码 0 | `[半径, 0, 0]` | 小锚点、局部近球形部件 | 球过大时，根部和附近饰物可能一开始就重叠。 |
| 盒，代码 1 | `[X半长, Y半长, Z半长]` | 需要覆盖平坦轮廓的上身、鞋和脚尖 | 把全长当半长会让每条边扩大一倍。 |
| 胶囊，代码 2 | `[半径, 圆柱段高, 0]` | 四肢、发束、窄布条、挂饰 | 两端还有半球，外形全长等于圆柱段高加两倍半径。 |

盒体适合手工补足扁平鞋底、较宽的胸背或衣料轮廓。自动间隙检测只针对球和胶囊，在计划中换成盒体后需要重新检查接触范围。

### 6.2 沿骨段放置动态胶囊

令骨根为 `P`，有效尾端为 `Q`，`D = Q − P`，骨段长 `L = ‖D‖`。有目标子骨就采用其起点，否则解析尾部字段。长轴退化时需改用合适的子骨、手动确定方向或跳过该段。

```text
A = P + sD                 起端半球的球心
B = P + tD                 末端半球的球心
C = (A + B) / 2            刚体中心
h = ‖B − A‖ = (t − s)L     圆柱段高
外形全长 = h + 2r
```

附录程序优先用长度合格的同类子骨起点作 Q。没有合适子骨时解析尾端。常规动态段采用 `s = 0.24`、`t = 0.83`，所以中心在 `P + 0.535D`，圆柱段高度为 `0.59L`。缩短轴段为两端的半球留空间。半径很大或骨段很短时仍会超出两端，应比较 `h + 2r` 和 L。

### 6.3 从真实蒙皮顶点取半径

每个符合权重门限的顶点 `V` 对应一个距离。把投影参数夹在 0 和 1 之间，可以正确处理落在端点之外的顶点。

```text
u = clamp( dot(V − P, D) / dot(D, D), 0, 1 )
F = P + uD
d = ‖V − F‖
```

对权重 ≥ 0.12 的记录计算距离，取 `r = clamp(0.67 × Q0.52(d), 下限 × H, 上限 × H)`。每个入选权重记录按一次计，不再乘权重。中间分位数能减少边缘离群点的影响，0.67 则给相邻层留出空间。门限、分位数和收缩比例均为工程起点，实际碰撞外壳可能比可见轮廓窄。手动指定但没有合格样本时，脚本会回退到半径下限。

| 动态部位 | 下限 / H | 上限 / H | H = 20 时半径范围 |
| --- | ---: | ---: | ---: |
| 头发 | 0.0038 | 0.0076 | 0.076–0.152 |
| 裙片 | 0.0070 | 0.0115 | 0.140–0.230 |
| 带子、蝴蝶结 | 0.0036 | 0.0062 | 0.072–0.124 |
| 腰挂饰、颈链 | 0.0032 | 0.0080 | 0.064–0.160 |
| 耳饰 | 0.0009 | 0.0023 | 0.018–0.046 |
| 可选胸部辅助球 | 0.0120 | 0.0170 | 0.240–0.340 |

### 6.4 身体碰撞体如何拟合

| 位置 | 轴段的选取 | 基础半径 / H |
| --- | --- | --- |
| 上半身、第 2 节、第 3 节、颈 | 相邻躯干点连线的 25%–74% | 0.039、0.041、0.045、0.021 |
| 头部 | 头骨起点上移一个偏移量，再从 `0.021H` 延到 `0.075H` | 0.043 |
| 大腿、小腿、踝至趾、脚尖 | 各自下一关节或有效尾端的 19%–83% | 0.031、0.027、0.025、0.020 |
| 肩、上臂、前臂、手 | 各自下一关节或有效尾端的 19%–83% | 0.021、0.020、0.018、0.017 |

头部偏移量取头骨到颈骨距离的 52%，限制在 `0.012H–0.038H`，没有颈骨时用 `0.02H`。头部固定半径，减少脸部和发丝权重混杂的影响。其他身体段有至少 20 个合格样本时，取点到**裁短后轴段**距离的第 51 百分位，限制在基础半径的 72%–122%。上身缺节时脚本会尝试颈骨或竖直短段，需观察是否与上层碰撞体过度重合。

### 6.5 将胶囊局部 Y 轴对准骨段

附录胶囊生成器让局部 Y 轴沿骨段方向。胶囊两端形状相同，若原方向向下，就把单位轴取反，减少接近 180° 的多余翻转。设取向后的单位轴为 `(x,y,z)`，附录生成器使用以下一组欧拉角，单位为弧度。

```text
rx = atan2(z, y)
ry = 0
rz = −asin(clamp(x, −1, 1))

由角度还原长轴
v = (−sin(rz), cos(rx) cos(rz), sin(rx) cos(rz))
对照目标轴 d，检查 abs(dot(v, d)) 接近 1
```

以上构造只覆盖附录程序使用的零偏航胶囊。若关节在某轴只允许单侧转动，倒转局部轴还需要重新核对限角正负。附录程序使用对称限角。

在 PMX 坐标中计算和保存后，MMD Tools 导入时会把位置变成 `(x,z,y) × scale`，旋转量按 `(−rx,−rz,−ry)` 映射，盒体尺寸交换 Y、Z，旋转上下限也随反号交换。手工写入 PMX 时重复做这一步，会让导入结果发生二次转换。[MMD Tools 导入代码](https://github.com/MMD-Blender/blender_mmd_tools/blob/main/mmd_tools/core/pmx/importer.py)

### 6.6 一节发梢的完整算例

下面使用一份真实模型的右侧发梢演算，全部数值为 PMX 单位。这里的顶点、位置和方向仅用于复算公式。

```text
H = 19.550207
P = (−0.843542, 15.516136, −1.278324)
D = ( 0.112399, −0.710595, −0.192803)
L = 0.744816
入选记录数 = 492
距离 Q0.52 = 0.270510
```

| 步骤 | 计算 | 结果，按未舍入输入回读 |
| --- | --- | --- |
| 拟合半径 | `0.270510 × 0.67 ≈ 0.181242`，超过 `0.0076H` | 取上限 0.148582 |
| 圆柱高 / 整体长 | `0.59L` 与 `0.59L + 2r` | 0.439442 / 约 0.736606 |
| 胶囊中心 | `P + 0.535D` | 约 (−0.783408, 15.135968, −1.381474) |
| 局部旋转 | 先把朝下的轴反向，再代入上式 | 约 (0.264947, 0, 0.151487) 弧度 |
| 关节位置 | 原骨根 P | 让发梢绕上一段末端转动 |
| 质量 | `0.744816 × 0.063 × 20 / 19.550207` | 0.048003 |
| 侧发局部限角 | `±(18,9,18)° × π/180` | 约 ±(0.314159,0.157080,0.314159) 弧度 |

**关节中心和刚体中心有不同用途。** 如果把关节放在胶囊中心，发丝会绕中间摆动，连接端容易错位。透视图中检查关节轴时先看骨根，再看胶囊覆盖范围。

<a id="mask"></a>

## 07　碰撞组、掩码和初始间隙

### 7.1 先列出允许接触的组合

组号为 0 到 15。某个刚体属于组 `g`，在位运算里对应 `1 << g`。附录程序的 `mask` 列给出文件里存放的 16 位数值。以 MMD Tools 导入器的解释为准，置位允许对方组参与碰撞，清零排除。PMX 规格表把这一栏标作“非碰撞组标志”，编辑器的复选框又可能表示选中即排除。核对时要同时看**原始十进制值、导入器的转换和界面的标签**。[掩码导入](https://github.com/MMD-Blender/blender_mmd_tools/blob/main/mmd_tools/core/pmx/importer.py) · [Bullet 默认双向筛选](https://github.com/bulletphysics/bullet3/blob/master/src/BulletCollision/BroadphaseCollision/btOverlappingPairCache.h)

```js
function mutuallyAllowed(a, b) {
  const aAcceptsB = (a.mask & (1 << b.group)) !== 0
  const bAcceptsA = (b.mask & (1 << a.group)) !== 0
  return aAcceptsB && bAcceptsA
}
```

通过筛选只代表这两个物体有资格发生接触。是否实际发生接触，还取决于姿势、距离、形状和宿主如何建立碰撞约束。

下表为附录生成器的组表。其他脚本可能把同一个编号分配给完全不同的部位。

| 组号 | 作用 | 原始 mask 与接触对象 |
| ---: | --- | --- |
| 0 | 锚点 | 0，提供关节参照 |
| 1、2、5 | 躯干与颈、头、手臂 | 64，允许第 6 组头发 |
| 3、4 | 左腿、右腿，包含脚 | 384，允许第 7 组裙片和第 8 组带子或挂饰 |
| 6 | 发束 | 最多 38，允许组 1、2、5，按间隙删减 |
| 7 | 裙片 | 最多 24，允许组 3、4 |
| 8 | 带子和挂饰 | 带子最多 24，吊坠与颈链默认 0 |
| 9、10 | 耳饰和可选辅助骨 | 0，靠惯性和关节摆动 |

**手算一次。** 想让组 7 的裙条被两腿推开，裙条需要 `2³ + 2⁴ = 24`，腿至少要有 `2⁷ = 128` 这一位。默认腿值 `384 = 128 + 256`，满足条件。如果裙条只保留 `8`，它只允许组 3 的左腿。如果想让组 8 的某个腰挂件也撞腿，将该挂件从 0 改为 24 时，腿已经包含 `2⁸`，还要确认挂件初始姿势和双腿有足够间隙。

### 7.2 为什么要在第一帧检查

两物体初始就大幅相交，解算器会尝试把它们推开。若同时被短关节拉住，可能持续抖动或瞬间弹飞。程序在生成计划时做以下筛选。

1. 排除动态段直接父刚体所在的身体组。头发之间、裙片之间不默认互撞。
2. 在目标组中找掩码允许当前动态类别的身体刚体。不存在候选就不设这一位。
3. 沿两根胶囊的轴段各取 13 个等间隔样点，双向求点到另一轴段的距离。球视为长度为 0 的轴段。
4. 只要距离小于 `r₁ + r₂ + 0.003H`，排除该碰撞组。一个组内只需一个成员过近就会影响整个组。

例如 H=20、发束半径 0.12、肩部半径 0.35，保留接触需要通过 0.53 的距离检查。最近样点只有 0.48 时，可以先调整中心位置或外壳厚度，再测试是否应该恢复手臂接触。程序只在 `plan` 阶段执行间隙筛选，直接改计划中的半径或掩码不会自动重算。

采样无法覆盖所有可能的最近点，严格处理可换成线段间解析最短距离。静止间隙也无法保证动作中不穿透。对于高速跨步、发束甩过肩头等动作，需逐帧检查。宿主实现的过滤也可能存在差异，详见第十三节。

<a id="tune"></a>

## 08　关节怎么连接，摆动参数怎么选

### 8.1 一个关节的六个自由度

创建类型 0 的弹簧六自由度关节。`a` 指父刚体，`b` 指子刚体。关节的初始位置为子骨根，初始旋转取子刚体旋转。这样父子双方共享同一个初始连接点。概念上，若刚体世界变换分别为 `Tₐ、Tᵦ`，关节变换为 `J`，两边的局部连接坐标系为 `Tₐ⁻¹J` 和 `Tᵦ⁻¹J`。运动时解算器尝试维持两个连接点重合。

- **三个平移轴**都设置 `moveMin = moveMax = [0,0,0]`，平移弹簧 `moveSpring` 也取零。平移锁定靠相等的上下界完成。
- **三个旋转轴**允许有限摆动。`angleMin` 取负值，`angleMax` 取正值。角度围绕关节局部轴定义，局部 Y 常沿骨段，适当限制扭转可减轻布片拧成绳的现象。
- **旋转弹簧**由 `angleSpring` 提供。它给偏离初始相对姿势的链节一个回正趋势。角度边界管活动范围，弹簧管回正强度，阻尼影响能量消散。三者需要分开调。

### 8.2 用简化物理模型理解参数

单轴、小角度且没有撞限位时，可用下面的近似帮助思考。

```text
I θ″ + c θ′ + k(θ − θ₀) ≈ τ外
I 为绕连接点的转动惯量，θ₀ 为参考角
c 为等效阻尼，k 为等效回正刚度
τ外 包含重力、根部加速和接触造成的力矩
```

离支点越远的质量对转动惯量贡献越大。相同的弹簧放在一长一短两根链节上，回摆节奏会不同。理想线性系统的固有角频率约为 `√(k/I)`。在真实解算中，PMX 的旋转阻尼字段与方程中的 c 没有直接数值等价关系，弹簧实现、时间步、碰撞和上游运动都会改变结果。不要用这个公式直接预测停摆帧数。

| 字段 | 它直接影响什么 | 观察与调整 |
| --- | --- | --- |
| `mass` | 惯性、受力及与相邻刚体的质量关系 | 长链相邻质量差过大时先平滑过渡。单独加重不保证更快下垂。 |
| `linear` | 平移速度衰减 | 约束点已锁定时也会影响整体动态。过高会显得拖滞。 |
| `angular` | 旋转速度衰减 | 停止后无碰撞仍反复摆动，可先小幅增加。 |
| `bounce` | 接触后的反弹 | 发丝布料初始取 0，减少碰撞后的弹跳。 |
| `friction` | 接触面的相对滑动 | 挂在肩上滑不下来时先排除嵌入，再试降低摩擦。无接触时改它作用有限。 |
| `angleMin / angleMax` | 每个局部轴的旋转范围 | 常撞极限会出现突然折角，先看轴向和动作方向。 |
| `angleSpring` | 回到参考姿势的趋势 | 持续塌下可以加强，过硬可减弱。改弹簧后重新看急停余摆。 |

### 8.3 可直接复算的初始参数

脚本将骨段长度 L 和模型高度 H 组合为 `mass = clamp(L × 系数 × 20 / H, 0.022, 0.28)`。归一化可以让不同尺寸角色的相似链节使用接近的质量。它没有完整模拟几何缩放后的密度、力矩与时间相似性。所有生成体的反弹为 0，摩擦为 0.19。

| 类别 | 质量系数 | 移动 / 旋转阻尼 | 局部 XYZ 对称限角，度 | XYZ 角弹簧 | 选择依据 |
| --- | ---: | --- | --- | --- | --- |
| 前发 | 0.063 | 0.63 / 0.80 | 12 / 7 / 13 | 3.4 / 2.2 / 3.4 | 缩小扫过眼睛和脸部的范围 |
| 侧发 | 0.063 | 0.63 / 0.80 | 18 / 9 / 18 | 3.2 / 1.9 / 3.2 | 允许转头滞后，限制扭转 |
| 其他发束 | 0.063 | 0.63 / 0.80 | 21 / 11 / 21 | 3.2 / 1.9 / 3.2 | 给长发和后发较大的摆幅 |
| 裙片 | 0.110 | 0.65 / 0.81 | 31 / 12 / 26 | 6.1 / 3.8 / 6.1 | 允许迈步时张开，抑制持续翻卷 |
| 腰带、飘带 | 0.058 | 0.68 / 0.82 | 24 / 11 / 24 | 3 / 1.8 / 3 | 让窄带可以跟随肢体甩动 |
| 吊坠、项链 | 0.054 | 0.70 / 0.84 | 21 / 10 / 22 | 3.3 / 1.9 / 3.3 | 优先控制颈部、腰部附近的小范围回摆 |
| 耳饰 | 0.043 | 0.70 / 0.84 | 19 / 9 / 21 | 0.36 / 0.22 / 0.36 | 短小部件的惯量小，较弱弹簧也能产生回正 |
| 可选辅助骨 | 0.320 | 0.84 / 0.89 | 6 / 4 / 6 | 8.5 / 6.5 / 8.5 | 仅在有独立合适骨骼且明确需要时使用 |

**角度写入 JSON 时用弧度。** 例如某段裙摆原限角为 ±(31,12,26)°，若需要把第一个轴收紧到 25°，就在对应的 `joints` 条目中替换这两个字段。下列片段只显示要改的部分，其他字段保留。

```json
{
  "angleMin": [-0.436332, -0.209440, -0.453786],
  "angleMax": [ 0.436332,  0.209440,  0.453786]
}
```

### 8.4 一次只调整一种因素

1. **先修几何。** 检查朝向、骨根、碰撞体厚度及初始重叠。若发丝已卡在头内，单纯加大阻尼可能让它更难脱出。
2. **再修接触。** 复制计划，把可疑段 `mask` 暂时改为 0，保持其他值不变。异常消失后逐组恢复，找出是哪一侧引起接触。
3. **再定范围。** 单次只改一个局部轴约 2°–5°，观察是否能完成目标动作并避免翻面。
4. **再调回正。** 每轮只将对应弹簧乘 0.9 或 1.1。根部过软会拖动整条链，末端过硬会失去细节。需要差异时分别调根部和末端。
5. **最后调停摆。** 单次将旋转阻尼改变约 0.02，固定动作、初始帧、播放速度和求解器设置，重新从头运行。比较峰值、停止半秒后的残余位移和回稳时间。
6. **保存试验记录。** 每一轮保留输入文件摘要、骨名、旧值、新值、观察帧、改动原因和结论。以上步幅是小范围试调建议，不能当成格式要求。

<a id="format"></a>

## 09　程序如何安全写入 PMX

### 9.1 先顺序解析文件

```text
签名与版本 → 8 个头部设置 → 双语名称和注释 → 顶点 → 面索引 → 贴图
→ 材质 → 骨骼 → 表情 → 显示框 → 刚体数与刚体 → 关节数与关节 → 2.1 软体区
```

PMX 使用小端字节序，开头为含尾随空格的 `PMX `，版本为 Float32。读取头部设置长度后依次取得编码、附加 UV 数、顶点/贴图/材质/骨骼/表情/刚体索引宽度。编码 0 为 UTF-16LE，1 为 UTF-8。每个字符串先写 Int32 字节长度，再写对应字节。顶点索引用无符号整数，骨骼和刚体引用用有符号整数，允许某些字段表达 −1。

不能搜索末尾八个零字节来猜测物理起点。顶点使用的 BDEF1、BDEF2、BDEF4、SDEF、QDEF 记录长度不同，SDEF 有三组三维额外数据。骨骼尾端、追加变形、固定轴、局部轴、外部父级与 IK 记录都受标志位控制。还要按表情类型和显示框项目类型跳过正确字节。附录的 `readPmx` 解析到显示框结尾时记录 `physicsOffset`。

### 9.2 刚体和关节的字段顺序

| 刚体字段，从上到下 | 编码与单位 |
| --- | --- |
| 本地名、英文名 | 两个带长度的字符串 |
| 骨骼引用 | 使用头部的骨骼索引宽度 |
| 组号、掩码、形状 | UInt8、UInt16、UInt8 |
| 尺寸、初始位置、初始旋转 | 三个 Float32 三维向量，旋转为弧度 |
| 质量、移动阻尼、旋转阻尼、反弹、摩擦 | 五个 Float32 |
| 模式 | UInt8 |

| 关节字段，从上到下 | 编码与单位 |
| --- | --- |
| 本地名、英文名 | 两个带长度的字符串 |
| 关节类型 | UInt8，本程序写 0 |
| 刚体 A、刚体 B | 各按头部刚体索引宽度写入 |
| 位置、旋转 | 两个三维向量，旋转为弧度 |
| 平移下限、平移上限、旋转下限、旋转上限 | 四个三维向量，旋转限值为弧度 |
| 平移弹簧、旋转弹簧 | 两个三维向量，弹簧系数不做角度换算 |

除两个字符串外，刚体每条占 `61 + 骨骼索引宽度` 字节，关节每条占 `97 + 2 × 刚体索引宽度` 字节。各区前有一个 Int32 计数。使用 1 字节有符号索引可引用 0–127，即最多 128 个刚体。新增第 129 个时至少需要 2 字节。

### 9.3 保留原始数据与处理已有物理

- 本方案保留 `[0, physicsOffset)` 的原始字节。若空间不够，只修改从 0 开始的偏移 16 处刚体索引宽度。然后写入两张新表，接回已确认兼容的尾部。原骨骼、权重、模型材质和贴图字符串保持不变。
- `plan` 记录输入文件 SHA-256。`apply` 先校验来源，再检查数字、尺寸、索引、父子顺序、关节锚点、平移锁定和动态骨覆盖。回读输出复核文件前后数据，最后才创建成品。
- 对已有物理的 PMX，首先导出旧刚体、关节、引用它们的冲量表情和软体锚点清单。要保留原编号，应优先考虑追加并复用正确的父刚体。如果重排，需同步更新所有引用及涉及的索引宽度，还要检查重复驱动和碰撞组冲突。附录程序拒绝自动合并。
- 如果原版和新文件都出现同样的鞋底拉伸、表情错位等问题，可通过关闭物理和回放原版动作定位。文件字节检查能证明数据保留，不能直接证明所有动画姿态都相同。

<a id="test"></a>

## 10　用同一套动作验收

### 10.1 文件检查和动作检查分开做

先在 PMXEditor 或兼容编辑器打开输出副本。显示刚体、关节和骨骼，分别从正面、侧面和俯视检查。关闭实体网格看链路，再恢复网格看碰撞外壳。记录明显偏离、骨根错位、鞋底外壳过厚、头部穿出脸部的部位。必要时在编辑器中只查看，不保存，以免引入额外数据变化。

在 MMD 中分别打开原版和物理版，保持动作、位置、时间起点、帧率和物理设置一致。单独测试各版本或分开场景，避免不同角色间互撞。每次改动后从同一起点重新初始化物理，顺序播放，跳帧定位仅用于观察已重现的问题。

| 试验 | 建议动作 | 观察点 |
| --- | --- | --- |
| 静止 | 静置约 3–5 秒 | 第一帧有无弹飞，随后是否持续抖动、垂落过多或脱节 |
| 头发 | 左右转头约 30°，低头、回正、停下 | 发根是否固定，刘海是否穿脸，侧发是否挂肩，发梢能否回稳 |
| 裙摆 | 左右抬腿、交叉步、下蹲再站起 | 腿部是否推开裙片，裙角是否翻面，两侧是否错位 |
| 饰物 | 快速转身、摆臂、急停 | 耳饰是否卡住，腰挂饰是否被腿持续推挤，带子是否抽动 |
| 主骨 | 原版和新文件分别关物理，再开物理 | 对比足首、脚尖、腿 IK、脚尖 IK、手腕和头部的姿势 |
| 实际动作 | 运行目标 VMD，检查最快动作及其后一秒 | 用帧号和骨名定位问题。正面正常时仍应复看侧面与背面。 |

### 10.2 如何度量摆动

把骨尾世界坐标直接拿来比较会混入整个人物的平移和旋转。为每条链向上查找第一个非动态祖先，用它当前姿势矩阵的逆矩阵把各段骨尾转回祖先局部空间。两者坐标必须在同一空间。如果使用 Blender 导入缩放，再除以导入比例，得到可对照的 PMX 长度量。

```text
u(t) = inverse(祖先姿势矩阵(t)) × 骨尾齐次坐标(t) / 导入比例
p₀   = 动作开始前稳定区间的 u 均值
p₁   = 结束后末段稳定区间的 u 均值
位移峰值 = 动作区间内 max ‖u(t) − p₀‖
停止半秒残余 = ‖u(停止帧 + 0.5 × fps) − p₁‖
```

两个版本使用同一误差门限。例如用 `max(0.02, 0.1 × 两版较大峰值)`。从停止帧开始，最后一次超过门限的下一帧可作为本次观察到的回稳帧。最后仍未稳定时延长记录，报告“观察期内未回稳”。这里的 0.02 针对示例模型尺度，其他比例需调整。还应比较两版静止姿态的差异，防止各自相对位移接近却一开始就垂在不同的位置。

局部关节转角可用父子刚体的相对四元数 `qₐ⁻¹ qᵦ` 相对于首帧的最小旋转角度。它代表一个合成角。三个欧拉轴各自未超限时，合成角也可能超过其中任意一个轴的限值。

<a id="case"></a>

## 11　实测示例与方法的边界

### 11.1 两个不同人物模型的文件测试

按第三节的五类规则，从本文提取脚本后实跑得到以下结果。西城樹里为 **93 个刚体、69 个关节**，浅倉透为 **102 个刚体、78 个关节**。两者原始模型数据复核通过，分别复制了 11 和 14 份贴图，均未发现缺图。此轮只检查了文件与贴图。

为检验全部类别，另一次测试省略规则文件，启用六类候选，结果见下表。与五类配置相比，西城樹里多出两个动态辅助刚体，浅倉透还需要为这两根辅助骨分别建立父级锚点。这说明动态骨多两根时，刚体总数可能多出四个。换模型时应依据实际父子关系解释数量差异。

| 测试模型 | 顶点 / 骨骼 | 跟随型 + 动态型 | 关节 | 复制的贴图 | 回读 |
| --- | ---: | ---: | ---: | ---: | --- |
| 西城樹里 | 46,278 / 212 | 24 + 71 | 71 | 11 | 原数据校验通过，缺图 0 |
| 浅倉透 | 46,234 / 182 | 26 + 80 | 80 | 14 | 原数据校验通过，缺图 0 |

另外用一个带空软体段的 PMX 2.1 测试样本验证过读写。程序能拒绝给已有物理文件重复生成、把别的模型的计划套进当前文件，以及覆盖同名成品。两个真实模型不足以代表所有骨架和命名方式。

### 11.2 同样数量的刚体为何能产生不同摆动

以下对照使用同一份浅倉透原模型。A 使用分部位定制参数，B 使用通用参数。两版均有 106 个刚体、80 个关节，附录程序以六类默认配置重新生成的文件与这里的 B 逐字节一致。对照数据来自既有的 Blender 离线模拟，脚本本身只做 PMX 文件处理。

**试验设置**　Blender 4.4.3、MMD Tools 4.5.14，导入比例 0.08，保留原骨名。每秒 30 帧，每帧 8 个子步，求解迭代 30，`non_collision_distance_scale = 4.0`。共 165 帧。1–43 帧静置，44–91 帧运动，第 91 帧回到中立，随后保持到第 165 帧。以 35–43 帧和 156–165 帧的均值分别作初始与末段基准。

下表给出复现实验时的运动输入。旋转轴按 Blender 坐标表示，用骨骼静置矩阵转换为局部轴，写四元数关键帧。1、43、91、165 帧都设为中立。脚部 IK 平移以 Blender 单位记录，左右脚的步幅分别乘 −1 和 +1。未另设曲线插值。

| 部位 | 中间关键帧和数值 |
| --- | --- |
| 頭，绕 Z | 52 帧 +34°，64 帧 −33°，77 帧 +28° |
| 首，绕 X | 52 帧 +11°，66 帧 −13°，76 帧 +12° |
| 上半身3，绕 Y | 55 帧 +15°，67 帧 −19°，78 帧 +10° |
| 下半身，绕 Z | 54 帧 +12°，67 帧 −15°，80 帧 +12° |
| 左ひじ，绕 X | 54 帧 +32°，66 帧 −6°，79 帧 +24° |
| 足 IK，平移 (0, 有符号步幅, 抬高) | 54 帧 (0.17, 0.12)，67 帧 (−0.17, 0.11)，79 帧 (0.14, 0.10) |

| 观察骨 | A / B 位移峰值 | 怎样解释 |
| --- | ---: | --- |
| `p02__HAIR_Side_R_A3` | 1.8426 / 2.1689 | B 侧发尖峰更大，出现时间从第 70 帧提前到第 60 帧。该段自身相对转角峰值反而从 13.17° 降到 11.41°，需连同上游链节观察。 |
| `p02__HAIR_Thin_A2` | 1.3539 / 1.2960 | 两版峰值接近，按同一门限测得回稳时间为 1.133 秒和 0.667 秒。 |
| `Skirt_R_C3` | 1.4230 / 1.5244 | 两版都在第 76 帧达到峰值。停止半秒残余为 0.6689 / 0.7887，回稳时间为 2.067 / 1.700 秒。 |
| `Belt_R_A1` | 0.3064 / 0.6891 | B 的峰值约为 A 的 2.25 倍，重点检查带子链根和腿部接触。 |
| `Pendant_R_A0` | 0.5552 / 0.0093 | 两版差异显著，下一节用单变量验证。 |
| `p03__acce_Earbob_L_A2` | 0.4606 / 0.4483 | 运动中峰值相近，回稳时间为 0.267 / 0.633 秒。仅比较最大位移会遗漏停摆差异。 |

### 11.3 用单变量试验找出右腰挂饰的主要差异

上述两个版本同时改变了尺寸、质量、阻尼、角弹簧与接触条件，无法凭两份计划直接确定主因。另存两份试验文件，每份都只改变右腰挂饰 `Pendant_R_A0` 的原始掩码。字节比较确认各自只有一个字节发生变化。每份文件从头重跑同一动作。

| 同一部位，其他参数保持各自版本原值 | 掩码 | 峰值 | 峰值帧 | 相对旋转峰值 |
| --- | ---: | ---: | ---: | ---: |
| A 原配置 | 24 | 0.5552 | 67 | 20.84° |
| A 关闭腿部接触 | 0 | 0.0093 | 64 | 0.48° |
| B 原配置 | 0 | 0.0093 | 65 | 0.49° |
| B 开启腿部接触 | 24 | 0.7566 | 67 | 26.60° |

**可以得出的结论**　在该模型和动作中，腿部接触是右腰挂饰出现明显位移的主要因素。两版开启接触后的峰值仍不同，说明几何和约束等其他因素也参与结果。只切换双腿合并的掩码无法断言是哪一条腿主导。下一轮可分别测 8 和 16。该结论不能直接套到所有饰物、发束或其他宿主。

<a id="faq"></a>

## 12　故障排查与交付单

| 现象 | 第一项检查 | 接着怎么做 |
| --- | --- | --- |
| 读入时提示 EOF、未知权重类型 | 文件签名、版本、是否截断 | 先在可信编辑器中检查原件，保留备份。不要对损坏文件直接写入。 |
| `EEXIST` 或来源摘要不符 | 目标重名，或输入文件已经变化 | 使用新的目录和文件名。原件发生变化就重新生成计划。 |
| 数量为零、漏掉一条链 | 名称、`only`、`omit`、权重和 IK | 按编号补充 `dynamic`，确认真实父骨及有效尾端。 |
| 初始弹飞或持续震颤 | 碰撞外壳嵌入、重复动态、锚点错位 | 暂时关闭疑似组碰撞，逐项恢复，再查质量差、局部轴和求解精度。 |
| 刚体动了，网格不动 | 骨绑定、顶点覆盖、模式、物理开关 | 在编辑器单独转动候选骨。缺权重时先报告需要重新绑定。 |
| 发束穿脸、挂肩 | 头颈外壳及组 1、2、5 | 同时核对两侧掩码及初始间隙。评估半径、链节长度与动作速度。 |
| 裙片被腿穿过 | 裙片与腿的双向组位、裙边覆盖 | 分别抬左右腿复测。需要时修正外壳朝向或扩大局部覆盖。 |
| 长裙裂开或像硬板 | 骨链密度、根部角度、相邻链差异 | 分根、末段调节。只有一根骨难以表现连续弯曲。 |
| 挂饰几乎不动 | 根部实际加速度、长度、旋转阻尼、掩码 | 判断是否需要碰撞，先做第十一节的单变量试验，再改弹簧。 |
| 脚尖、鞋底拉长 | 原版同一 VMD、物理版关物理、开物理三组对照 | 若原版同样出现，检查踝与脚尖的权重过渡、脚 IK、动作比例及插值。仅凭画面无法断定哪项是原因。 |
| Blender 正常，MMD 有差异 | 导入缩放、物理开关、帧率、初始化和过滤方式 | 用同一动作从头顺播，以实际交付宿主表现为准。 |
| 材质白色或丢失 | `missingTextures` 和相对路径 | 检查子目录、大小写、文件编码和冲突项，解压到全新位置再次加载。 |

### 可以随模型交付的检查报告模板

```text
项目 / 版本 / 处理日期
原文件名称与 SHA-256
PMX 版本、顶点数、骨骼数、原刚体数与关节数
生成范围及漏项原因
身体角色、自动识别修正、排除骨、特殊链
跟随刚体数 / 动态刚体数 / 关节数
关键碰撞组、例外、限角和阻尼调整记录
原始数据复核、刚体索引宽度变化
贴图总数 / 已复制 / 缺失 / 路径冲突
实际测试软件、版本、动作、帧率、起止帧
静止、转头、抬腿、急停、目标动作的观察
原版与开关物理的差异
尚未测试的项目、残余穿插、复现帧和下一轮建议
交付文件名、相对目录、使用说明
```

- [ ] 原件和旧版都保留，新 PMX 能独立打开。
- [ ] 需要摆动的网格有实际骨骼驱动，控制骨和 IK 没有被误选。
- [ ] 计划中的数量与回读一致，动态段无孤立、重复驱动和错接。
- [ ] 初始姿势、快动作和急停都已检查。未测试的项目有清楚标记。
- [ ] 贴图路径和压缩包层级在新目录验收，分享范围符合原资源使用说明。

<a id="refs"></a>

## 13　参考了什么资料，为什么选它们

### 13.1 生成方法的依据

**模型本身**决定骨骼结构、可变形区域、实际尺寸及需要避开的身体部件。这里通过两份拥有不同骨名和服装结构的 PMX 检查算法能否复用。用于调试的 PMX、贴图和动作没有嵌入本文，运行时只需提供自己的模型。

**PMXEditor 附带的《PMX仕様》**用于复核磁盘布局和单位。参考版本为 PMXEditor 0.2.7.3 的 `Lib/PMX仕様/PMX仕様.txt`。该版约第 156–173 行是头部与索引宽度，第 220 行附近是顶点权重类型，第 508–558 行是刚体、关节和弧度字段，第 999 行附近是冲量表情引用。其他版本可按章节查找。该文件在写入后核验格式时尤其有用，运行程序无需安装 PMXEditor。

**MMD Tools**的实际读写和建模代码用来核对另一套软件怎样理解同一个 PMX。开发与模拟采用 4.5.14 版本，下列位置对应当时源码，链接指向项目公开分支，行号可能随更新移动。建议按函数名查找。

| 定位点 | 查阅理由与结论 |
| --- | --- |
| `core/pmx/__init__.py`，`Rigid` 约第 1416 行，`Joint` 约第 1504 行 | 对照字段的读取和写入顺序，分清一个刚体绑定的骨骼编号与一个关节引用的两个刚体编号。[PMX 数据结构与读写](https://github.com/MMD-Blender/blender_mmd_tools/blob/main/mmd_tools/core/pmx/__init__.py) |
| `core/pmx/importer.py`，`__importRigids` 第 456 行，`__importJoints` 第 505 行 | 检查位置的轴序、旋转符号、碰撞掩码取反以及角度上下限交换。导入时对位置应用缩放。[PMX 导入器](https://github.com/MMD-Blender/blender_mmd_tools/blob/main/mmd_tools/core/pmx/importer.py) |
| `core/rigid_body.py`，第 105、204、252–257 行 | 检查刚体和关节的 Blender 旋转顺序以及六个轴的弹簧开关。[刚体和约束构建](https://github.com/MMD-Blender/blender_mmd_tools/blob/main/mmd_tools/core/rigid_body.py) |
| `properties/rigid_body.py`，约第 185、246–257 行 | 对照界面中的碰撞排除组、质量参数、尺寸和角弹簧属性。[刚体及关节属性](https://github.com/MMD-Blender/blender_mmd_tools/blob/main/mmd_tools/properties/rigid_body.py) |
| `core/model.py`，`buildRigids` 第 1484 行起 | 查看排除碰撞时怎样设置已有约束或添加辅助约束。理解为何某一套 Blender 设置会影响对照结果。[模型构建代码](https://github.com/MMD-Blender/blender_mmd_tools/blob/main/mmd_tools/core/model.py) |

### 13.2 物理原理与可移植性核查

以下 Bullet 源码用于整理指南时复核形状定义、过滤逻辑和解算概念。运行附录程序无需自行编译这些项目。

- **Bullet 的胶囊定义**。用于核查局部轴和圆柱段高度。若把胶囊全长填入高度字段，两端会分别多出一个半径。[btCapsuleShape.h](https://github.com/bulletphysics/bullet3/blob/master/src/BulletCollision/CollisionShapes/btCapsuleShape.h)
- **Bullet 的碰撞过滤代码**。用于核查默认的双向组位判断，解释为什么只给一方设置允许位仍可能没有接触。[btOverlappingPairCache.h](https://github.com/bulletphysics/bullet3/blob/master/src/BulletCollision/BroadphaseCollision/btOverlappingPairCache.h)
- **Bullet 的弹簧约束与阻尼代码**。用于区分平衡位置、刚度、刚体速度衰减和解算步长。源码展示了一种具体实现，测试使用的宿主版本和求解器设置仍会影响数值。[六自由度弹簧约束](https://github.com/bulletphysics/bullet3/blob/master/src/BulletDynamics/ConstraintSolver/btGeneric6DofSpringConstraint.cpp) · [刚体速度衰减](https://github.com/bulletphysics/bullet3/blob/master/src/BulletDynamics/Dynamics/btRigidBody.cpp)
- **MMD Tools 项目说明**。作者列出了 Blender 的碰撞掩码模拟方式、Bullet 版本及约束实现差异。本文所有逐帧数值都限定在记录的 Blender 环境和测试动作内。[Rigid Body Physics Limitations](https://github.com/MMD-Blender/blender_mmd_tools#rigid-body-physics-limitations)

### 13.3 如何区分规则和经验

**文件事实**包括骨骼名字、位置、父骨、顶点权重、已有刚体数和最终文件中的数值。**几何计算**包括骨链线段、点到线段的距离、分位数和胶囊中心。**制作选择**包括权重阈值、收缩比例、碰撞余量、限角、质量、阻尼与弹簧。**仿真观测**包括试验动作下的峰值、回稳时间与关节间隙。

第六至第八节的初值是一套有实测记录的制作选择。PMX 规格定义字段怎样存储，Bullet 和插件源码解释字段怎样被使用。具体模型最终应取多少阻尼、何时与腿接触、允许多大摆幅，需要用模型形状和目标动作验证。

<a id="code"></a>

## 附录　可独立运行的完整 Node.js 程序

**文件名**　`pmx-rig.cjs`。这是唯一需要提取的完整程序。上文的小段公式、JSON、PowerShell 命令和碰撞演示函数无需拼接到源码。初次使用请先阅读[第三节](#run)。程序只负责创建计划、写入 PMX、校验和按需复制贴图，不启动 MMD 或 Blender。

| 想调整的部分 | 搜索函数或变量 |
| --- | --- |
| PMX 二进制读取与写入 | `readPmx`、`writePhysics`、`requireEmptyPhysics` |
| 身体骨别名和动态分类 | `centerRoles`、`sideRoles`、`classify`、`selectBodyBones` |
| 顶点门限和高度 | `analyze`、`quantile` |
| 形状、半径与初始碰撞 | `fitBody`、`capsule`、`clearAtRest`、`contacts` |
| 各部位质量、限角和阻尼 | `addDynamic` 内的 `spec` |
| 校验、资源和命令入口 | `validateRecords`、`checkChains`、`verify`、`copyTextures`、`main` |

<details>
<summary>展开完整源码，复制代码块内的全部内容</summary>

```javascript
'use strict';
// PMX physics guide | Node.js | inspect → plan → apply → verify
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

// PMX binary reader
function readPmx(buffer) {
  let offset = 0;
  const take = (size) => {
    const start = offset;
    if (!Number.isSafeInteger(size) || size < 0) throw Error(`Invalid field size at byte ${start}`);
    offset += size;
    if (offset > buffer.length) throw Error(`Unexpected EOF at ${start}`);
    return start;
  };
  const uint8 = () => buffer.readUInt8(take(1));
  const uint16 = () => buffer.readUInt16LE(take(2));
  const int32 = () => buffer.readInt32LE(take(4));
  const float = () => buffer.readFloatLE(take(4));
  const vec = (count = 3) => Array.from({length: count}, float);
  const array = (count, read) => {
    if (count < 0 || count > buffer.length) throw Error(`Invalid count ${count} at ${offset}`);
    return Array.from({length: count}, (_, i) => read(i));
  };
  if (buffer.toString('ascii', take(4), 4) !== 'PMX ') throw Error('Invalid PMX signature');
  const rawVersion = float();
  const version = Math.round(rawVersion * 10) / 10;
  if (Math.abs(rawVersion - version) > 1e-5) throw Error("Invalid PMX version");
  if (version !== 2 && version !== 2.1) throw Error(`Unsupported PMX version ${version}`);
  const header = array(uint8(), uint8);
  const [encoding, additionalUv, vertexSize, textureSize, materialSize, boneSize, morphSize, rigidSize] = header;
  if (header.length !== 8 || ![0, 1].includes(encoding) || additionalUv > 4 || !header.slice(2).every((size) => [1, 2, 4].includes(size))) {
    throw Error('Invalid PMX header');
  }
  const string = () => {
    const length = int32();
    const start = take(length);
    return buffer.toString(encoding === 0 ? 'utf16le' : 'utf8', start, start + length);
  };
  const index = (size) => buffer.readIntLE(take(size), size);
  const boneIndex = () => index(boneSize);
  const name = string();
  const english = string();
  const comment = string();
  const englishComment = string();
  const vertices = array(int32(), () => {
    const position = vec();
    take(20 + 16 * additionalUv);
    const type = uint8();
    let weights;
    if (type === 0) {
      weights = [[boneIndex(), 1]];
    } else if (type === 1 || type === 3) {
      const ids = [boneIndex(), boneIndex()];
      const weight = float();
      weights = [[ids[0], weight], [ids[1], 1 - weight]];
      if (type === 3) take(36);
    } else if (type === 2 || type === 4) {
      const ids = array(4, boneIndex);
      weights = ids.map((id) => [id, float()]);
    } else {
      throw Error(`Unknown weight type ${type}`);
    }
    take(4);
    return {position, weights};
  });
  const faces = array(int32(), () => buffer.readUIntLE(take(vertexSize), vertexSize));
  const textures = array(int32(), string);
  let faceOffset = 0;
  const materials = array(int32(), () => {
    const name = string();
    const english = string();
    take(65);
    const texture = index(textureSize);
    const sphere = index(textureSize);
    const sphereMode = uint8();
    const toon = uint8() === 0 ? index(textureSize) : uint8();
    const memo = string();
    const faceCount = int32();
    const start = faceOffset;
    faceOffset += faceCount;
    return {name, english, texture, sphere, sphereMode, toon, memo, faceCount, start};
  });
  if (faceOffset !== faces.length) throw Error('Material face counts mismatch');
  const ikInvolved = new Set();
  const bones = array(int32(), (id) => {
    const name = string();
    const english = string();
    const position = vec();
    const parent = boneIndex();
    const layer = int32();
    const flags = uint16();
    const tail = flags & 1 ? boneIndex() : vec();
    const inherit = flags & 0x300 ? [boneIndex(), float()] : null;
    if (flags & 0x400) take(12);
    if (flags & 0x800) take(24);
    if (flags & 0x2000) take(4);
    if (flags & 0x20) {
      ikInvolved.add(id);
      ikInvolved.add(boneIndex());
      take(8);
      array(int32(), () => {
        ikInvolved.add(boneIndex());
        if (uint8()) take(24);
      });
    }
    return {name, english, position, parent, layer, flags, tail, inherit};
  });
  const morphSizes = [morphSize + 4, vertexSize + 12, boneSize + 28,
    ...Array(5).fill(vertexSize + 16), materialSize + 113, morphSize + 4, rigidSize + 25];
  const morphs = array(int32(), () => {
    const name = string();
    const english = string();
    const panel = uint8();
    const type = uint8();
    const count = int32();
    if (morphSizes[type] === undefined) throw Error(`Unknown morph type ${type}`);
    take(count * morphSizes[type]);
    return {name, english, panel, type, count};
  });
  const frames = array(int32(), () => {
    const name = string();
    const english = string();
    const special = uint8();
    const items = array(int32(), () => {
      const type = uint8();
      if (type !== 0 && type !== 1) throw Error(`Invalid display frame item ${type}`);
      return {type, target: index(type === 0 ? boneSize : morphSize)};
    });
    return {name, english, special, items};
  });
  const physicsOffset = offset;
  const rigids = array(int32(), () => ({
    name: string(), english: string(), bone: boneIndex(), group: uint8(), mask: uint16(),
    shape: uint8(), size: vec(), position: vec(), rotation: vec(), mass: float(),
    linear: float(), angular: float(), bounce: float(), friction: float(), mode: uint8(),
  }));
  const joints = array(int32(), () => ({
    name: string(), english: string(), type: uint8(), a: index(rigidSize), b: index(rigidSize),
    position: vec(), rotation: vec(), moveMin: vec(), moveMax: vec(), angleMin: vec(), angleMax: vec(),
    moveSpring: vec(), angleSpring: vec(),
  }));
  return {ikInvolved, version, header, encoding, boneSize, rigidSize, name, english, comment, englishComment,
    vertices, faces, textures, materials, bones, morphs, frames, physicsOffset, rigids, joints, tail: buffer.subarray(offset)};
}

// Bone selection, geometry and joint presets
const zero = [0, 0, 0];
const plus = (a, b) => a.map((value, axis) => value + b[axis]);
const minus = (a, b) => a.map((value, axis) => value - b[axis]);
const times = (a, factor) => a.map((value) => value * factor);
const dot = (a, b) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);
const length = (a) => Math.hypot(...a);
const lerp = (a, b, t) => plus(a, times(minus(b, a), t));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const normalized = (name) => name.normalize('NFKC').toLowerCase().replace(/[\s_.-]/g, '');
const quantile = (items, f) => items.sort((a, b) => a - b)[Math.floor((items.length - 1) * f)];

const groups = {anchor: 0, body: 1, head: 2, legL: 3, legR: 4, arm: 5, hair: 6, skirt: 7, trim: 8, jewelry: 9, chest: 10};
const mask = (ids) => ids.reduce((value, id) => value | (1 << id), 0);
const kinds = ['hair', 'skirt', 'ribbon', 'pendant', 'earring', 'chest'];
const centerRoles = {
  pelvis: ['下半身', '骨盆', 'lower body', 'pelvis', 'hips'],
  torso: ['上半身', 'upper body', 'spine', 'spine 1'],
  chest: ['上半身2', '胸部', 'upper body 2', 'chest', 'spine 2'],
  upperChest: ['上半身3', 'upper body 3', 'upper chest', 'spine 3'],
  neck: ['首', '颈', '脖子', 'neck'],
  head: ['頭', '头', '头部', 'head'],
};
const sideRoles = {
  thigh: [['足', '大腿'], ['leg', 'thigh', 'up leg', 'upper leg']],
  knee: [['ひざ', '膝', '膝盖', '小腿'], ['knee', 'shin', 'calf', 'lower leg']],
  ankle: [['足首', '脚踝'], ['ankle', 'foot']],
  toe: [['つま先', '爪先', '脚尖', '脚趾'], ['toe', 'toes', 'toe base']],
  shoulder: [['肩', '肩膀'], ['shoulder', 'clavicle']],
  arm: [['腕', '上臂'], ['arm', 'upper arm']],
  elbow: [['ひじ', '肘', '手肘', '前臂'], ['elbow', 'forearm', 'lower arm']],
  wrist: [['手首', '手腕'], ['wrist', 'hand']],
  finger: [['中指1'], ['middle 1', 'middle finger 1', 'middle1']],
};

function classify(bone) {
  const name = `${bone.name} ${bone.english}`.normalize('NFKC').toLowerCase();
  const key = normalized(bone.name);
  if (/(?:end|tip|先端|末端)\d*$/.test(key)) return undefined;
  if (/^(?:p\d+)?(?:hair|hairbonegp|hairroot|髪|髪親|头发|发根|skirt|skirtroot|スカート|スカート親|裙摆|裙根)$/.test(key)) return undefined;
  if (/earring|earbob|イヤリング|ピアス|耳飾|耳环|耳坠/.test(name)) return 'earring';
  if (/hair|bangs|ponytail|あほ毛|アホ毛|前髪|後髪|後ろ髪|横髪|髪束|もみあげ|头发|发束|发尾|刘海|马尾|辫子/.test(name)) return 'hair';
  if (/skirt|dress[ _.-]*hem|スカート|裾|裙摆|裙边|衣摆/.test(name)) return 'skirt';
  if (/pendant|necklace|spine.*chain|ペンダント|ネックレス|吊坠|项链|挂件/.test(name)) return 'pendant';
  if (/ribbon|bows?|belt|scarf|リボン|ベルト|マフラー|蝴蝶结|飘带|丝带|腰带|围巾/.test(name)) return 'ribbon';
  if (/opai|oppai|breast|バスト|胸揺|胸摇/.test(name)) return 'chest';
  return undefined;
}

function analyze(model) {
  const samples = model.bones.map(() => []);
  const children = model.bones.map(() => []);
  for (const {position, weights} of model.vertices) {
    if (!position.every(Number.isFinite)) throw Error('PMX has a non-finite vertex position');
    for (const [id, weight] of weights) {
      if (samples[id] && weight >= .12) samples[id].push(position);
    }
  }
  model.bones.forEach((bone, id) => {
    if (!bone.position.every(Number.isFinite)) throw Error(`Invalid bone position at index ${id}`);
    if (bone.parent >= 0 && children[bone.parent]) children[bone.parent].push(id);
  });
  const y = model.vertices.map(({position}) => position[1]);
  const height = quantile(y, .995) - quantile(y, .005);
  if (!Number.isFinite(height) || height <= 0) throw Error('Cannot derive a positive model height from vertices');
  return {samples, children, height};
}

function pointSegmentDistance(point, a, b) {
  const delta = minus(b, a);
  const norm = dot(delta, delta);
  const t = norm ? clamp(dot(minus(point, a), delta) / norm, 0, 1) : 0;
  return length(minus(point, lerp(a, b, t)));
}

function capsule(a, b, radius) {
  const delta = minus(b, a);
  const span = length(delta);
  assert.ok(span > 0 && radius > 0, 'Degenerate capsule');
  const [x, y, z] = times(delta, (delta[1] < 0 ? -1 : 1) / span);
  return {shape: 2, size: [radius, span, 0], position: lerp(a, b, .5),
    rotation: [Math.atan2(z, y), 0, -Math.asin(clamp(x, -1, 1))], a, b};
}

function sphere(position, radius) {
  return {shape: 0, size: [radius, 0, 0], position, rotation: zero, a: position, b: position};
}

function selectBodyBones(model, overrides, warnings) {
  const aliases = new Map();
  model.bones.forEach((bone, index) => {
    for (const name of new Set([normalized(bone.name), normalized(bone.english)])) {
      if (!aliases.has(name)) aliases.set(name, []);
      aliases.get(name).push(index);
    }
  });
  const result = {};
  function select(role, names) {
    if (Object.hasOwn(overrides, role)) {
      if (overrides[role] !== null) result[role] = overrides[role];
      return;
    }
    for (const name of names) {
      const matches = aliases.get(normalized(name));
      if (matches?.length === 1) {
        result[role] = matches[0];
        return;
      }
      if (matches?.length > 1) {
        warnings.push(`Ambiguous ${role} alias "${name}": ${matches.join(', ')}. Set its index in rules.body.`);
        return;
      }
    }
  }
  for (const [role, names] of Object.entries(centerRoles)) select(role, names);
  for (const [side, japanese, english] of [['L', '左', 'left'], ['R', '右', 'right']]) {
    for (const [role, [ja, en]] of Object.entries(sideRoles)) {
      select(role + side, [...ja.map((name) => japanese + name),
        ...en.flatMap((name) => [english + name, name + english, name + side, side + name])]);
    }
  }
  return result;
}

function draftPlan(model, data, rules, sourceSha256) {
  const warnings = [];
  const {samples, children, height: h} = data;
  const ruleKeys = ['body', 'dynamic', 'omit', 'only'];
  assert.ok(rules && typeof rules === 'object' && !Array.isArray(rules) &&
    Object.keys(rules).every((key) => ruleKeys.includes(key)), 'Expected rules with body, dynamic, omit or only');
  const {body: bodyRules = {}, dynamic: dynamicRules = {}, omit = [], only = kinds} = rules;
  assert.ok(Array.isArray(only) && only.length && only.every((kind) => kinds.includes(kind)), 'Invalid rules.only dynamic types');
  assert.ok([bodyRules, dynamicRules].every((value) => value && typeof value === 'object' && !Array.isArray(value)), 'Invalid rule map');
  const validId = (id) => Number.isInteger(id) && id >= 0 && id < model.bones.length;
  const validRoles = new Set([...Object.keys(centerRoles), ...Object.keys(sideRoles).flatMap((key) => [key + 'L', key + 'R'])]);
  for (const [role, id] of Object.entries(bodyRules)) {
    assert.ok(validRoles.has(role) && (id === null || validId(id)), `Invalid body override for ${role}`);
  }
  for (const [id, kind] of Object.entries(dynamicRules)) {
    assert.ok(/^\d+$/.test(id) && validId(Number(id)) && kinds.includes(kind), `Invalid dynamic override at bone ${id}`);
  }
  assert.ok(Array.isArray(omit) && omit.every(validId), 'Invalid rules.omit bone indices');
  const omitted = new Set(omit);
  const body = selectBodyBones(model, bodyRules, warnings);
  const bodyIds = new Set(Object.values(body));
  assert.equal(bodyIds.size, Object.keys(body).length, "Two body roles share a bone. Set rules.body explicitly.");
  const candidates = new Map();
  model.bones.forEach((bone, id) => {
    if (omitted.has(id)) return;
    const override = dynamicRules[id];
    if (bodyIds.has(id)) {
      assert.ok(!override, `Bone ${id} is assigned both a body and a dynamic role`);
      return;
    }
    const kind = override || (samples[id].length > 0 ? classify(bone) : undefined);
    if (!only.includes(kind)) return;
    if (model.ikInvolved.has(id)) {
      warnings.push('Excluded IK bone ' + id + ' ' + bone.name);
      return;
    }
    if (bone.inherit || (bone.flags & 0x1000)) {
      warnings.push('Check inherited transform or after-physics bone ' + id + ' ' + bone.name);
    }
    if (!samples[id].length) warnings.push('Manual selection without weight samples: ' + id);
    candidates.set(id, kind);
  });

  const rigids = [];
  const joints = [];
  const byBone = new Map();
  const pos = (id) => model.bones[id]?.position;
  function addRigid(id, shape, info) {
    const bone = model.bones[id];
    const record = {name: bone.name, english: bone.english || bone.name, bone: id, mode: 0,
      group: groups.anchor, mask: 0, mass: 0, linear: .65, angular: .80, bounce: 0, friction: .19,
      ...shape, ...info};
    byBone.set(id, rigids.length);
    rigids.push(record);
  }
  function getTail(id) {
    const {tail, position} = model.bones[id];
    if (Array.isArray(tail)) return plus(position, tail);
    return pos(tail);
  }
  function fitBody(id, a, b, base, type, collisionGroups, fit = true) {
    if (id === undefined || byBone.has(id) || length(minus(b, a)) < h * .001) return;
    const radius = fit && samples[id].length >= 20
      ? clamp(quantile(samples[id].map((p) => pointSegmentDistance(p, a, b)), .51), base * .72, base * 1.22)
      : base;
    addRigid(id, capsule(a, b, radius), {group: type, mask: mask(collisionGroups)});
  }
  const hairTarget = [groups.hair];
  for (const [from, to, offset, radius] of [
    ['torso', 'chest', .053, .039], ['chest', 'upperChest', .057, .041], ['upperChest', 'neck', .092, .045], ['neck', 'head', .038, .021],
  ]) {
    const id = body[from];
    if (id === undefined) continue;
    const a = pos(id);
    const b = pos(body[to]) || (from === 'torso' || from === 'chest' ? pos(body.neck) : undefined) || plus(a, [0, h * offset, 0]);
    fitBody(id, lerp(a, b, .25), lerp(a, b, .74), h * radius, groups.body, hairTarget);
  }
  if (body.head !== undefined) {
    const a = pos(body.head);
    const headOffset = body.neck === undefined ? h * .02 : clamp(length(minus(a, pos(body.neck))) * .52, h * .012, h * .038);
    fitBody(body.head, plus(a, [0, headOffset + h * .021, 0]), plus(a, [0, headOffset + h * .075, 0]),
      h * .043, groups.head, hairTarget, false);
  }
  for (const [side, legGroup] of [['L', groups.legL], ['R', groups.legR]]) {
    const legTargets = [groups.skirt, groups.trim];
    const links = [
      ['thigh', 'knee', .031, legGroup, legTargets], ['knee', 'ankle', .027, legGroup, legTargets],
      ['ankle', 'toe', .025, legGroup, legTargets], ['toe', null, .020, legGroup, legTargets],
      ['shoulder', 'arm', .021, groups.arm, hairTarget], ['arm', 'elbow', .020, groups.arm, hairTarget],
      ['elbow', 'wrist', .018, groups.arm, hairTarget], ['wrist', 'finger', .017, groups.arm, hairTarget],
    ];
    for (const [from, to, radius, type, targets] of links) {
      const id = body[from + side];
      if (id === undefined) continue;
      const a = pos(id);
      const b = (to && pos(body[to + side])) || getTail(id);
      if (b && length(minus(a, b)) > h * .003) fitBody(id, lerp(a, b, .19), lerp(a, b, .83), h * radius, type, targets);
    }
  }

  const colliders = rigids.slice();
  const contactSamples = Array.from({length: 13}, (_, i) => i / 12);
  function clearAtRest(shape, collider) {
    const threshold = shape.size[0] + collider.size[0] + h * .003;
    return contactSamples.every((t) => pointSegmentDistance(lerp(shape.a, shape.b, t), collider.a, collider.b) >= threshold &&
      pointSegmentDistance(lerp(collider.a, collider.b, t), shape.a, shape.b) >= threshold);
  }
  function contacts(shape, type, choices) {
    return mask(choices.filter((id) => {
      const targets = colliders.filter((c) => c.group === id && c.mask & (1 << type));
      return targets.length && targets.every((c) => clearAtRest(shape, c));
    }));
  }

  const visiting = new Set();
  function addDynamic(id) {
    if (byBone.has(id)) return;
    if (visiting.has(id)) throw Error(`Cycle in selected bone chain at index ${id}`);
    visiting.add(id);
    const bone = model.bones[id];
    const parent = bone.parent;
    const kind = candidates.get(id);
    if (!validId(parent)) {
      warnings.push(`Skipped ${bone.name} (${id}): no valid parent bone for an anchor.`);
      visiting.delete(id);
      return;
    }
    if (candidates.has(parent)) addDynamic(parent);
    if (!byBone.has(parent)) addRigid(parent, sphere(bone.position, h * .005), {});
    const a = bone.position;
    const options = children[id].filter((next) => candidates.get(next) === kind && length(minus(a, pos(next))) > h * .001);
    if (options.length > 1) warnings.push('Branched dynamic bone ' + id + ', checked in index order: ' + options.join(','));
    const child = options[0];
    const b = child === undefined ? getTail(id) : pos(child);
    if (!b || length(minus(b, a)) <= h * .001) {
      warnings.push(`Skipped ${bone.name} (${id}): tail is missing or has zero length.`);
      visiting.delete(id);
      return;
    }
    const span = length(minus(b, a));
    const bang = /front|bangs|前髪|刘海/.test(bone.name.toLowerCase());
    const side = /side|横髪/.test(bone.name.toLowerCase());
    const spec = {
      hair: {group: groups.hair, r: [.0038, .0076], mass: .063, linear: .63, angular: .80,
        angles: bang ? [12, 7, 13] : side ? [18, 9, 18] : [21, 11, 21],
        spring: bang ? [3.4, 2.2, 3.4] : [3.2, 1.9, 3.2], targets: [groups.head, groups.body, groups.arm]},
      skirt: {group: groups.skirt, r: [.007, .0115], mass: .11, linear: .65, angular: .81,
        angles: [31, 12, 26], spring: [6.1, 3.8, 6.1], targets: [groups.legL, groups.legR]},
      ribbon: {group: groups.trim, r: [.0036, .0062], mass: .058, linear: .68, angular: .82,
        angles: [24, 11, 24], spring: [3.0, 1.8, 3.0], targets: [groups.legL, groups.legR]},
      pendant: {group: groups.trim, r: [.0032, .008], mass: .054, linear: .70, angular: .84,
        angles: [21, 10, 22], spring: [3.3, 1.9, 3.3], targets: []},
      earring: {group: groups.jewelry, r: [.0009, .0023], mass: .043, linear: .70, angular: .84,
        angles: [19, 9, 21], spring: [.36, .22, .36], targets: []},
      chest: {group: groups.chest, r: [.012, .017], mass: .32, linear: .84, angular: .89,
        angles: [6, 4, 6], spring: [8.5, 6.5, 8.5], targets: []},
    }[kind];
    const measured = quantile(samples[id].map((p) => pointSegmentDistance(p, a, b)), .52);
    const radius = clamp((measured ?? h * spec.r[0]) * .67, h * spec.r[0], h * spec.r[1]);
    const shape = kind === 'chest' ? sphere(lerp(a, b, .2), radius) : capsule(lerp(a, b, .24), lerp(a, b, .83), radius);
    const parentIndex = byBone.get(parent);
    const directBodyGroup = rigids[parentIndex].group;
    const targets = spec.targets.filter((group) => group !== directBodyGroup);
    const childIndex = rigids.length;
    addRigid(id, shape, {mode: 1, group: spec.group, mask: contacts(shape, spec.group, targets),
      mass: clamp(span * spec.mass * 20 / h, .022, .28), linear: spec.linear, angular: spec.angular});
    const angles = times(spec.angles, Math.PI / 180);
    joints.push({name: bone.name, english: bone.english || bone.name, a: parentIndex, b: childIndex, position: a,
      rotation: shape.rotation, moveMin: zero, moveMax: zero, angleMin: times(angles, -1), angleMax: angles,
      moveSpring: zero, angleSpring: spec.spring});
    visiting.delete(id);
  }

  for (const id of candidates.keys()) addDynamic(id);
  if (candidates.size === 0) warnings.push('No weighted secondary chains detected. Inspect bones and use rules.dynamic to identify them.');
  if (joints.length > 0 && !Object.hasOwn(body, 'head') && [...candidates.values()].includes('hair')) warnings.push('Head collision bone was not identified.');
  if ([...candidates.values()].includes('skirt') && !colliders.some((c) => c.group === groups.legL || c.group === groups.legR)) {
    warnings.push('Skirt detected with no leg colliders. Check rules.body.');
  }
  const counts = Object.fromEntries(kinds.map((kind) => [kind, 0]));
  for (const rigid of rigids) {
    if (rigid.mode === 1) counts[candidates.get(rigid.bone)]++;
    delete rigid.a;
    delete rigid.b;
  }
  return {schema: 1, sourceSha256, model: model.name, height: h, body, groups, dynamicByKind: counts, warnings, rigids, joints};
}

// Non-destructive binary writer
function requireEmptyPhysics(model) {
  if (model.rigids.length || model.joints.length) throw Error('This PMX already contains rigid bodies or joints');
  if (model.version === 2.1 && (model.tail.length !== 4 || model.tail.readInt32LE(0) !== 0)) {
    throw Error('Automatic insertion requires an empty PMX 2.1 soft-body section');
  }
  if (model.version === 2 && model.tail.length) throw Error('Unexpected data after PMX 2.0 physics');
  if (model.morphs.some(({type, count}) => type === 10 && count > 0)) {
    throw Error('This model uses impulse morphs with rigid-body references');
  }
}

function writePhysics(original, model, rigids, joints) {
  requireEmptyPhysics(model);
  const rigidSize = [1, 2, 4].find((size) => size >= model.rigidSize && rigids.length <= 2 ** (size * 8 - 1));
  assert.ok(rigidSize, 'Rigid index width exceeded');
  const prefix = Buffer.from(original.subarray(0, model.physicsOffset));
  // PMX header settings begin at byte 9. The eighth setting is the rigid-index width.
  prefix[16] = rigidSize;
  const chunks = [prefix];
  function put(value, size, method) {
    const bytes = Buffer.alloc(size);
    bytes[method](value, 0, size);
    chunks.push(bytes);
  }
  const i32 = (value) => put(value, 4, 'writeInt32LE');
  const u8 = (value) => put(value, 1, 'writeUInt8');
  const u16 = (value) => put(value, 2, 'writeUInt16LE');
  const index = (value, size) => put(value, size, 'writeIntLE');
  const f32 = (value) => {
    assert.ok(Number.isFinite(value), 'Non-finite physics parameter');
    put(value, 4, 'writeFloatLE');
  };
  const vector = (values) => values.forEach(f32);
  function string(value) {
    const bytes = Buffer.from(value, model.encoding === 0 ? 'utf16le' : 'utf8');
    i32(bytes.length);
    chunks.push(bytes);
  }

  i32(rigids.length);
  for (const r of rigids) {
    string(r.name);
    string(r.english);
    index(r.bone, model.boneSize);
    u8(r.group);
    u16(r.mask);
    u8(r.shape);
    vector(r.size);
    vector(r.position);
    vector(r.rotation);
    [r.mass, r.linear, r.angular, r.bounce, r.friction].forEach(f32);
    u8(r.mode);
  }

  i32(joints.length);
  for (const j of joints) {
    string(j.name);
    string(j.english);
    u8(0);
    index(j.a, rigidSize);
    index(j.b, rigidSize);
    [j.position, j.rotation, j.moveMin, j.moveMax, j.angleMin, j.angleMax, j.moveSpring, j.angleSpring].forEach(vector);
  }

  const output = Buffer.concat([...chunks, model.tail]);
  const check = readPmx(output);
  assert.ok(output.subarray(0, check.physicsOffset).equals(prefix));
  assert.equal(check.rigids.length, rigids.length);
  assert.equal(check.joints.length, joints.length);
  assert.ok(check.tail.equals(model.tail));
  for (const r of check.rigids) {
    assert.ok(r.bone >= -1 && r.bone < model.bones.length);
    assert.ok(r.group >= 0 && r.group < 16);
    assert.ok([0, 1, 2].includes(r.shape));
    assert.ok([0, 1, 2].includes(r.mode));
    assert.ok(r.size.slice(0, [1, 3, 2][r.shape]).every((value) => value > 0));
  }
  for (const j of check.joints) {
    assert.ok(j.a >= 0 && j.a < rigids.length);
    assert.ok(j.b >= 0 && j.b < rigids.length && j.a !== j.b);
  }
  return output;
}

// Commands and checks
const checksum = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (value) => JSON.stringify(value, null, 2);
const readJson = (filename) => JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
const save = (filename, bytes) => fs.writeFileSync(filename, bytes, {flag: 'wx'});

function describe(model) {
  const {height, samples, children} = analyze(model);
  const materials = model.bones.map(() => new Set());
  model.materials.forEach((m, i) => {
    for (let f = m.start; f < m.start + m.faceCount; f++) {
      for (const [id, w] of model.vertices[model.faces[f]].weights) {
        if (w >= .12 && materials[id]) materials[id].add(i);
      }
    }
  });
  return {name: model.name, version: model.version, height, vertices: model.vertices.length,
    header: model.header, physicsOffset: model.physicsOffset, tailBytes: model.tail.length,
    impulseMorphs: model.morphs.filter(m => m.type === 10 && m.count > 0).length,
    materials: model.materials.map(m => m.name), existingRigids: model.rigids.length, existingJoints: model.joints.length, textures: model.textures,
    bones: model.bones.map((bone, index) => {
      const weighted = samples[index];
      const bounds = weighted.length ? [Math.min, Math.max].map((choose) => [0, 1, 2].map((axis) =>
        weighted.reduce((value, point) => choose(value, point[axis]), weighted[0][axis]))) : null;
      return {index, name: bone.name, english: bone.english, parent: bone.parent, position: bone.position,
        tail: bone.tail, flags: bone.flags, children: children[index], inherit: bone.inherit,
        ikInvolved: model.ikInvolved.has(index), materials: [...materials[index]], weightedVertices: weighted.length, bounds, candidate: classify(bone)};
    })};
}

function validateRecords(model, {rigids, joints}) {
  const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const numeric = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  assert.ok(Array.isArray(rigids) && rigids.length && Array.isArray(joints), 'Expected rigid and joint arrays with at least one rigid');
  for (const [i, r] of rigids.entries()) {
    assert.ok(typeof r.name === 'string' && typeof r.english === 'string', `Invalid name on rigid ${i}`);
    assert.ok(Number.isInteger(r.bone) && numeric(r.bone, -1, model.bones.length - 1), `Invalid bone on rigid ${i}`);
    assert.ok(Number.isInteger(r.group) && numeric(r.group, 0, 15) && Number.isInteger(r.mask) && numeric(r.mask, 0, 65535), `Invalid group or mask on rigid ${i}`);
    assert.ok([0, 1, 2].includes(r.mode) && [0, 1, 2].includes(r.shape), `Invalid shape or mode on rigid ${i}`);
    assert.ok([r.size, r.position, r.rotation].every(vector) && r.size.slice(0, [1, 3, 2][r.shape]).every((v) => v > 0), `Invalid geometry on rigid ${i}`);
    assert.ok(numeric(r.mass, r.mode === 0 ? 0 : 1e-8, 1e8) && [r.linear, r.angular, r.bounce].every((v) => numeric(v, 0, 1)) &&
      numeric(r.friction, 0, 1e4), `Invalid physical parameters on rigid ${i}`);
  }
  for (const [i, j] of joints.entries()) {
    assert.ok(typeof j.name === 'string' && typeof j.english === 'string', `Invalid name on joint ${i}`);
    assert.ok([j.a, j.b].every((id) => Number.isInteger(id) && numeric(id, 0, rigids.length - 1)) && j.a !== j.b, `Invalid pair on joint ${i}`);
    const vectors = [j.position, j.rotation, j.moveMin, j.moveMax, j.angleMin, j.angleMax, j.moveSpring, j.angleSpring];
    assert.ok(vectors.every(vector), `Invalid vector on joint ${i}`);
    assert.ok(j.moveMin.every((v, axis) => v <= j.moveMax[axis]) && j.angleMin.every((v, axis) => v <= j.angleMax[axis]), `Flipped limits on joint ${i}`);
    assert.ok([...j.moveSpring, ...j.angleSpring].every((v) => v >= 0), `Negative spring on joint ${i}`);
  }
}

function checkChains(model, {rigids, joints}) {
  const used = new Set(), linked = new Set();
  for (const r of rigids) {
    assert.ok(r.bone >= 0 && !used.has(r.bone), 'Missing or duplicate binding ' + r.bone);
    used.add(r.bone);
    assert.ok(r.mode === 0 || (r.mode === 1 && !model.ikInvolved.has(r.bone)), 'Unexpected mode or dynamic IK bone');
  }
  assert.ok(joints.length > 0, 'No dynamic joints. Check names, weights and rules before applying.');
  for (const j of joints) {
    const child = rigids[j.b], bone = model.bones[child.bone];
    assert.ok((j.type ?? 0) === 0 && child.mode === 1 && j.a < j.b && !linked.has(j.b), 'Invalid parent order or duplicate child');
    assert.equal(rigids[j.a].bone, bone.parent, 'Expected direct parent for ' + child.name);
    assert.ok(j.position.every((v,i) => Math.abs(v - bone.position[i]) < 1e-5), 'Misplaced pivot ' + child.name);
    assert.ok([...j.moveMin,...j.moveMax,...j.moveSpring].every(v => v === 0), 'Translation must stay locked');
    linked.add(j.b);
  }
  assert.equal(linked.size, rigids.filter(r => r.mode === 1).length, 'Unconnected dynamic rigid');
}

function verify(source, base, output, patched) {
  requireEmptyPhysics(base);
  checkChains(patched, patched);
  const expected = Buffer.from(source.subarray(0, base.physicsOffset));
  expected[16] = patched.rigidSize;
  assert.ok(output.subarray(0, patched.physicsOffset).equals(expected), 'Data outside physics changed');
  assert.ok(patched.tail.equals(base.tail), 'Data after physics changed');
  assert.ok(patched.rigidSize >= base.rigidSize, 'Unexpected reduction of rigid-index width');
  validateRecords(patched, patched);
}

function textureFile(modelPath, value) {
  // PMX paths are commonly Windows-style even on other platforms.
  if (!value || /^[\\/]|:/.test(value)) return undefined;
  const parts = value.split(/[\\/]/).filter((part) => part && part !== '.');
  if (!parts.length || parts.some((part) => /[. ]$|[<>"|?*\u0000-\u001f]/.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) return undefined;
  let file = path.dirname(path.resolve(modelPath));
  for (const part of parts) {
    file = path.join(file, part);
    if (fs.lstatSync(file, {throwIfNoEntry: false})?.isSymbolicLink()) return undefined;
  }
  return file;
}

function hasFile(filename) {
  return !!filename && fs.statSync(filename, {throwIfNoEntry: false})?.isFile() === true;
}

function copyTextures(input, output, textures) {
  const copied = [];
  const missing = [];
  const needsReview = [];
  const collisions = [];
  for (const relative of new Set(textures)) {
    if (!relative) continue;
    const from = textureFile(input, relative);
    const to = textureFile(output, relative);
    if (!from || !to) {
      needsReview.push(relative);
    } else if (!hasFile(from)) {
      missing.push(relative);
    } else if (hasFile(to)) {
      if (!fs.readFileSync(from).equals(fs.readFileSync(to))) collisions.push(relative);
    } else {
      fs.mkdirSync(path.dirname(to), {recursive: true});
      fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
      copied.push(relative);
    }
  }
  return {copied, missing, needsReview, collisions};
}

function main(command, args) {
  const allowed = {inspect: [1], plan: [2, 3], apply: [3], verify: [2], 'copy-textures': [2]};
  if (!allowed[command]?.includes(args.length)) {
    throw Error([
      'node pmx-rig.cjs inspect <model.pmx>',
      'node pmx-rig.cjs plan <model.pmx> <plan.json> [rules.json]',
      'node pmx-rig.cjs apply <model.pmx> <plan.json> <output.pmx>',
      'node pmx-rig.cjs verify <model.pmx> <output.pmx>',
      'node pmx-rig.cjs copy-textures <model.pmx> <output.pmx>',
    ].join('\n'));
  }
  const [input, second, third] = args;
  const original = fs.readFileSync(input);
  const model = readPmx(original);
  if (command === 'inspect') return {sourceSha256: checksum(original), ...describe(model)};
  if (command === 'plan') {
    requireEmptyPhysics(model);
    const rules = third ? readJson(third) : {};
    const plan = draftPlan(model, analyze(model), rules, checksum(original));
    save(second, json(plan) + '\n');
    return {plan: second, rigids: plan.rigids.length, joints: plan.joints.length, dynamicByKind: plan.dynamicByKind,
      warnings: plan.warnings};
  }
  if (command === 'apply') {
    const plan = readJson(second);
    assert.equal(plan.schema, 1, 'Unsupported plan schema');
    assert.equal(plan.sourceSha256, checksum(original), 'Plan was created for a different PMX');
    validateRecords(model, plan);
    checkChains(model, plan);
    const output = writePhysics(original, model, plan.rigids, plan.joints);
    verify(original, model, output, readPmx(output));
    save(third, output);
    return {output: third, rigids: plan.rigids.length, joints: plan.joints.length};
  }
  const output = fs.readFileSync(second);
  const patched = readPmx(output);
  verify(original, model, output, patched);
  if (command === 'copy-textures') return copyTextures(input, second, patched.textures);
  return {unchangedModelData: true, rigidIndexWidth: patched.rigidSize, rigids: patched.rigids.length,
    joints: patched.joints.length, missingTextures: patched.textures.filter((value) => value && !hasFile(textureFile(second, value)))};
}

try {
  console.log(json(main(process.argv[2], process.argv.slice(3))));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
```

</details>

