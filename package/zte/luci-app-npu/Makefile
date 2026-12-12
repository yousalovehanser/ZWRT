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
PKG_RELEASE:=1
PKG_MAINTAINER:=yousalovehanser
PKG_LICENSE:=GPL-2.0-only

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
