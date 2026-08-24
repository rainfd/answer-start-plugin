# DSH 回到回答开头插件

为 DSH 的每条已完成助手回答提供一个“回到回答开头”按钮。

## 功能

点击回答操作栏中的 `↑` 按钮后，插件会：

1. 找到按钮所属回答的 `turn-tail`；
2. 回溯到同一轮的用户消息；
3. 跳过 `context` 等上下文行；
4. 定位到该轮第一个 `assistant-step`；
5. 在真实的 DSH 对话滚动容器中平滑滚动到回答开头；
6. 在顶部保留约 16px 间距。

插件不会把目标错误地定位到回答末尾的操作栏，也不会跳到下一轮回答。

## 文件

```text
answer-start-plugin.js  # Client Cordis Plugin 实现
README.md               # 项目说明
```

## 实现方式

这是一个纯 Client 端 Cordis Plugin：

- 不需要 Host 端代码；
- 不需要 RPC、文件访问或持久化；
- 使用 `conversation.chat.assistant-actions` Slot 添加按钮；
- 使用 DSH 的聊天锚点和 `data-chat-flow-kind` 判断回答正文起点；
- 使用 `styles.insert()` 注入并由插件生命周期自动清理样式。

源码文件是 Cordis Package 的 Client 函数体，交给 DSH 的动态插件加载器时直接作为
`code.client` 使用，不包含 TypeScript、JSX 或 `import`。

## 验证

在一个包含 10 个回答的真实 DSH 会话中完成了自动验证：

- 按钮数量：10
- 通过数量：10/10
- 每个目标节点类型：`assistant-step`
- 每个目标顶部偏移：16px
- 未定位到 `turn-tail`
- 未落到下一轮消息附近

## 当前运行状态

开发验证期间使用的动态插件是 `ansup-1/pkg-12`。动态 Cordis Plugin 只存在于当前
DSH 进程；进程重启后不会自动保留。

本仓库保存的是已经验证过的插件源码，后续可以将它集成到 DSH 的正式源码或持久化
Plugin Bundle 中。当前安装环境使用的是 DSH 发布版 npm 包，并非上游源码 checkout，
因此本仓库本身不会自动修改已安装的 DSH。
