#
# Copyright (C) 2026 zhoufla
# Copyright (C) 2026 yousalovehanser (ZWRT adaptation)
#
# This is free software, licensed under the GNU General Public License v2.
#

include $(TOPDIR)/rules.mk

LUCI_TITLE:=ZX279133 NPU 硬件卸载状态
LUCI_DESCRIPTION:=显示 NPPT 硬件流表占用（IKEY / ZCAM / DDR / 老化表）、卸载会话计数与 conntrack 用量。
LUCI_DEPENDS:=+luci-base +ucode-mod-fs
LUCI_PKGARCH:=all

PKG_VERSION:=1.1.0
PKG_RELEASE:=2
PKG_MAINTAINER:=yousalovehanser
PKG_LICENSE:=GPL-2.0-only

include $(TOPDIR)/feeds/luci/luci.mk

# 装完让 rpcd 重新扫描 /usr/share/rpcd/ucode，否则 ubus 里看不到 luci.npu
define Package/luci-app-npu/postinst
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	chmod 755 /usr/share/rpcd/ucode/luci.npu 2>/dev/null
	/etc/init.d/rpcd restart >/dev/null 2>&1
	rm -f /tmp/luci-indexcache* 2>/dev/null
fi
exit 0
endef

# call BuildPackage - OpenWrt buildroot signature
