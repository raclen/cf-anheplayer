# 洛雪音源 Release 检查（us-gcp 本机定时任务）

每天北京时间 **09:00** 在 `us-gcp` 这台永久免费实例上检查上游仓库 `guoyue2010/lxmusic-` 是否有新 Release，有新版本时发一封 Resend 邮件。

不需要任何 GCP 云 API、不需要授权、不产生额外费用。

## 组成

| 文件 | 作用 |
| --- | --- |
| `lxmusic_release_check.py` | 检查 GitHub Release → 对比本地基线 → 发邮件 → 写回基线（纯标准库） |
| `install.sh` | 安装脚本 + systemd service/timer，幂等 |

运行期文件：

| 路径 | 说明 |
| --- | --- |
| `/opt/lxmusic-release-check/lxmusic_release_check.py` | 脚本 |
| `/etc/lxmusic-release/notify-secrets.json` | Resend 凭据（0600 root） |
| `/var/lib/lxmusic-release/state.json` | 基线（上次提醒的版本） |

## 安装

```bash
sudo bash install.sh /home/muxu10086/.codex/notify-secrets.json
```

安装脚本会：装脚本 → 写凭据 → 建状态目录 → 写 systemd 单元 → 启用 timer → 用当前最新版本初始化基线（不发邮件）。

## 验证

```bash
# 只检查，不发信、不写基线
sudo python3 /opt/lxmusic-release-check/lxmusic_release_check.py --dry-run

# 发一封测试邮件（不写基线）
sudo python3 /opt/lxmusic-release-check/lxmusic_release_check.py --test-email

# 定时器状态
systemctl list-timers lxmusic-release-check.timer
journalctl -u lxmusic-release-check.service -n 50 --no-pager
```

## 行为

- 无新版本：不发送任何通知，直接退出
- 有新版本：发邮件成功后才写基线；**邮件失败不写基线**，第二天会再提醒
- 基线文件缺失：用当前最新版本初始化，不会误报
- 网络错误自动重试 3 次（间隔 3s / 6s）

## 常用改动

- **改时间**：编辑 `/etc/systemd/system/lxmusic-release-check.timer` 的 `OnCalendar`，然后 `systemctl daemon-reload && systemctl restart lxmusic-release-check.timer`
- **换收件人**：改 `/etc/lxmusic-release/notify-secrets.json` 的 `resend.to`（或重新跑 `install.sh`）
- **重置基线**：删除 `/var/lib/lxmusic-release/state.json`，下次运行会重新初始化

## 卸载

```bash
sudo systemctl disable --now lxmusic-release-check.timer
sudo rm -f /etc/systemd/system/lxmusic-release-check.{service,timer}
sudo rm -rf /opt/lxmusic-release-check /etc/lxmusic-release /var/lib/lxmusic-release
sudo systemctl daemon-reload
```

> 早期的 Cloud Functions 版本（需 GCP 授权与云资源）已于 2026-11-30 删除，本目录是本机方案唯一实现。
