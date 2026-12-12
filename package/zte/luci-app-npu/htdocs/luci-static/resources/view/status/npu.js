'use strict';
'require view';
'require poll';
'require rpc';

var callStatus = rpc.declare({
	object: 'luci.npu',
	method: 'status',
	expect: { '': {} }
});

function pct(used, total) {
	if (!total)
		return 0;

	var v = used * 100 / total;

	return v > 100 ? 100 : Math.round(v * 10) / 10;
}

function fmt(n) {
	if (n == null)
		return '?';

	return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function levelColor(p) {
	if (p >= 90)
		return '#e05252';
	if (p >= 75)
		return '#d98a1f';
	return null;
}

function bar(used, total) {
	var p = pct(used, total);
	var color = levelColor(p);
	var style = 'width:' + p + '%' + (color ? ';background-color:' + color : '');

	return E('div', { 'class': 'cbi-progressbar', 'title': p + '%' }, [
		E('div', { 'style': style })
	]);
}

function cell(text, attrs) {
	return E('td', Object.assign({ 'class': 'td', 'style': 'padding:10px 8px' }, attrs || {}), [ text ]);
}

function kpiCard(title, value, sub, color) {
	return E('div', {
		'style': 'border:1px solid var(--border-color-medium,rgba(128,128,128,.25));' +
			'border-radius:8px;padding:12px 14px;background:var(--background-color-high,rgba(128,128,128,.04))'
	}, [
		E('div', { 'style': 'font-size:12px;opacity:.68;margin-bottom:4px' }, [ title ]),
		E('div', {
			'style': 'font-size:20px;font-weight:600;line-height:1.2' +
				(color ? ';color:' + color : '')
		}, [ value ]),
		E('div', { 'style': 'font-size:11px;opacity:.6;margin-top:4px;line-height:1.4' }, [ sub ])
	]);
}

function tierRow(label, usedDisplay, used, total, note, indent) {
	var p = pct(used, total);
	var labelStyle = 'font-weight:500' + (indent ? ';padding-left:14px' : '');
	var noteStyle = 'font-size:11px;opacity:.6;line-height:1.5' + (indent ? ';padding-left:14px' : '');

	return E('tr', { 'class': 'tr' }, [
		E('td', { 'class': 'td left', 'style': 'padding:10px 8px' }, [
			E('div', { 'style': labelStyle }, [ label ]),
			E('div', { 'style': noteStyle }, [ note || '' ])
		]),
		cell(usedDisplay, { 'style': 'text-align:right;white-space:nowrap;padding:10px 8px' }),
		cell(p + '%', { 'style': 'text-align:right;white-space:nowrap;padding:10px 8px' }),
		cell(bar(used, total), { 'style': 'width:30%;padding:10px 8px' })
	]);
}

function build(s) {
	var zcamTotal = (s.zcam && s.zcam.total) ? s.zcam.total : 5120;
	var zcamUsed = (s.zcam && s.zcam.used != null) ? s.zcam.used : 0;
	var zcamExact = (s.zcam_exact === true);
	var zcamPrefix = zcamExact ? '' : '≥ ';

	var zcamNote;
	if (zcamExact) {
		zcamNote = '4 × 5 × 256 共享热表；含 multi (' + fmt(s.ikey.used) + ') + full (' +
			fmt(s.full_zcam) + ') + LAN MAC (' + fmt(s.zcam_hosts || 0) + ')';
	} else {
		zcamNote = '4 × 5 × 256 共享热表；当前为流表下限（multi + full），不含少量 LAN MAC';
	}

	var fullNote;
	if (s.full_zcam > (s.full_zcam_threshold || 256)) {
		fullNote = '前 ' + fmt(s.full_zcam_threshold || 256) + ' 条优先入 ZCAM，其余 ' +
			fmt(s.full_zcam_fallback) + ' 条为 DDR CRC32 冲突回退兜底（共享 5,120 槽位）';
	} else {
		fullNote = 'IKEY 用尽、PPPoE 下行或 DDR 冲突兜底；超过 ' +
			fmt(s.full_zcam_threshold || 256) + ' 后新流溢出到 DDR';
	}

	var zcamPct = pct(zcamUsed, zcamTotal);
	var agePct = pct(s.age.used, s.age.total);
	var ctPct = pct(s.conntrack, s.conntrack_max);

	var cards = E('div', {
		'style': 'display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:10px 0 16px'
	}, [
		kpiCard('硬件加速流数', fmt(s.submitted) + ' 条', '单向流计数（1 条连接 ≈ 2 条流）'),
		kpiCard('总流表水位（age）', agePct + '%',
			fmt(s.age.used) + ' / ' + fmt(s.age.total) + '（真正并发上限）', levelColor(agePct)),
		kpiCard('ZCAM 热表水位', zcamPrefix + zcamPct + '%',
			zcamPrefix + fmt(zcamUsed) + ' / ' + fmt(zcamTotal) + (zcamExact ? '（含 MAC）' : '（流表下限）'),
			levelColor(zcamPct)),
		kpiCard('conntrack 会话', ctPct + '%',
			fmt(s.conntrack) + ' / ' + fmt(s.conntrack_max), levelColor(ctPct))
	]);

	var rows = [
		tierRow('ZCAM 共享热表', zcamPrefix + fmt(zcamUsed) + ' / ' + fmt(zcamTotal),
			zcamUsed, zcamTotal, zcamNote, false),
		tierRow('├─ multi 表项（IKEY）', fmt(s.ikey.used) + ' / ' + fmt(s.ikey.total),
			s.ikey.used, s.ikey.total,
			'普通 IPv4 NAT 优先走这里，每条占 1 个 IKEY + 1 个 ZCAM 槽', true),
		tierRow('├─ full 表项（ZCAM）', fmt(s.full_zcam) + ' 条',
			s.full_zcam, zcamTotal, fullNote, true),
		tierRow('DDR bulk（SE 哈希）', fmt(s.ddr.used) + ' / ' + fmt(s.ddr.total),
			s.ddr.used, s.ddr.total,
			'CRC32 定桶、一桶一槽，冲突时自动回退 ZCAM', false),
		tierRow('老化表（age）', fmt(s.age.used) + ' / ' + fmt(s.age.total),
			s.age.used, s.age.total,
			'硬件 age 位，决定可同时加速的总流数上限', false),
		tierRow('统计组（stat）', fmt(s.stat.used) + ' / ' + fmt(s.stat.total),
			s.stat.used, s.stat.total,
			'端点共享计数（当前 ' + fmt(s.stat_groups) + ' 组），不是连接数上限', false)
	];

	var table = E('table', { 'class': 'table' }, [
		E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th left' }, [ '资源层' ]),
			E('th', { 'class': 'th', 'style': 'text-align:right' }, [ '已用 / 上限' ]),
			E('th', { 'class': 'th', 'style': 'text-align:right' }, [ '占用' ]),
			E('th', { 'class': 'th' }, [ '' ])
		])
	]);

	for (var i = 0; i < rows.length; i++)
		table.appendChild(rows[i]);

	var facts = [
		[ '加速中（submitted）', fmt(s.submitted) + ' 条', false ],
		[ '其中 IPv4-in-IPv6', fmt(s.tun4in6) + ' 条', false ],
		[ '被拒（refused）', fmt(s.refused) + ' 条', s.refused > 0 ],
		[ '已退休（retired）', fmt(s.retired) + ' 条', false ],
		[ '状态不确定（uncertain）', fmt(s.uncertain) + ' 条', s.uncertain > 0 ],
		[ 'conntrack 会话', fmt(s.conntrack) + ' / ' + fmt(s.conntrack_max), false ],
		[ '数据源', s.ctrl || '?', false ]
	];

	var ftable = E('table', { 'class': 'table' });
	for (var j = 0; j < facts.length; j++) {
		var valStyle = 'text-align:right;padding:8px;white-space:nowrap' +
			(facts[j][2] ? ';color:#e05252;font-weight:600' : '');
		ftable.appendChild(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td left', 'style': 'padding:8px' }, [ facts[j][0] ]),
			E('td', { 'class': 'td', 'style': valStyle }, [ facts[j][1] ])
		]));
	}

	return E('div', {}, [
		cards,
		E('h3', {}, [ 'NPU 硬件加速流表' ]),
		E('p', { 'style': 'opacity:.7;font-size:12px;margin:0 0 8px' }, [
			'数据读取自 ' + (s.dev ? s.dev + ' ' : '') + 'fnoffload debugfs summary（O(1) 计数，每 5 秒刷新）。' +
			'内核 ' + (s.kernel || '?') + '。IKEY 只是第一级快速索引，装满后驱动会改写 full/DDR；' +
			'真正决定总并发上限的是老化表（age）。'
		]),
		table,
		E('h3', { 'style': 'margin-top:20px' }, [ '会话与异常' ]),
		ftable,
		E('p', { 'style': 'opacity:.6;font-size:11px;line-height:1.6;margin-top:12px' }, [
			'「被拒」是装表失败的总数，最常见原因是存储不足（IKEY / ZCAM / DDR 桶冲突）与驱动不支持的规则；',
			'失败的流不会丢包，只是继续走软件转发。「状态不确定」出现在删除硬件条目失败后，驱动会隔离该流。'
		])
	]);
}

return view.extend({
	load: function() {
		return callStatus();
	},

	render: function(s) {
		var body = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, [ 'NPU 加速' ])
		]);

		function draw(st) {
			if (!st || st.ok !== true) {
				body.replaceChildren(
					E('h2', {}, [ 'NPU 加速' ]),
					E('div', { 'class': 'alert-message warning' }, [
						E('p', {}, [ '未检测到 fnoffload 接口，页面读不到 NPPT 流表统计。' ]),
						E('ul', { 'style': 'margin:6px 0 0 18px;font-size:12px;line-height:1.7' }, [
							E('li', {}, [ '确认 kmod-zte-fnoffload 已加载：', E('code', {}, [ 'lsmod | grep fnoffload' ]) ]),
							E('li', {}, [ '确认 debugfs 已挂载且存在控制节点：', E('code', {}, [ 'ls /sys/kernel/debug/zte-fnoffload-*/' ]) ]),
							E('li', {}, [ '该页面仅适用于 ZX279133（NPPT）平台' ])
						])
					])
				);
				return;
			}

			body.replaceChildren(E('h2', {}, [ 'NPU 加速' ]), build(st));
		}

		draw(s);

		poll.add(function() {
			if (document.hidden)
				return Promise.resolve();
			return callStatus().then(draw);
		}, 5);

		if (typeof document !== 'undefined' && document.addEventListener) {
			document.addEventListener('visibilitychange', function() {
				if (!document.hidden)
					callStatus().then(draw);
			});
		}

		return body;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
