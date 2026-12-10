'use strict';
'require view';
'require dom';
'require poll';
'require rpc';
'require uci';
'require ui';

/*
 * Prism · SEC 加速面板
 *
 * 数据全部来自核的 `/zxsec`（Klash/Sing-Box 兼容形状），由 prism-ctl 在本机
 * 转一次，所以浏览器的请求永远不碰 9090，也不需要把 ctrl_secret 交给页面。
 *
 * 探针走核里新加的 `GET /zxsec/bench`：直接对设备下合成记录，绕开记录层，
 * 因此看到的是「一个 op 在这台机器上到底多贵」，不是某次实测的混合结果。
 */

var callZxsec = rpc.declare({
	object: 'luci.prism',
	method: 'zxsec',
	expect: { '': {} }
});

var callBench = rpc.declare({
	object: 'luci.prism',
	method: 'zxsec_bench',
	params: [ 'len', 'batch', 'iters', 'mode' ],
	expect: { '': {} }
});

var callReset = rpc.declare({
	object: 'luci.prism',
	method: 'zxsec_reset',
	expect: { '': {} }
});

function num(v) {
	var n = parseFloat(v);
	return isFinite(n) ? n : 0;
}

function fmtBytes(b) {
	b = num(b);
	if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GiB';
	if (b >= 1048576) return (b / 1048576).toFixed(2) + ' MiB';
	if (b >= 1024) return (b / 1024).toFixed(1) + ' KiB';
	return b.toFixed(0) + ' B';
}

function fmtInt(n) {
	return num(n).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function badge(text, ok) {
	return E('span', {
		'style': 'display:inline-block;padding:1px 8px;border-radius:10px;font-size:11px;font-weight:600;' +
			(ok ? 'background:#dcfce7;color:#166534;border:1px solid #86efac;'
			    : 'background:#fef2f2;color:#991b1b;border:1px solid #fecaca;')
	}, text);
}

function card(title, hint, body) {
	var head = E('div', {
		'style': 'display:flex;align-items:baseline;gap:8px;margin:0 0 8px 0;'
	}, [
		E('strong', { 'style': 'font-size:14px;' }, title),
		hint ? E('span', { 'class': 'ifacebadge', 'style': 'font-size:11px;opacity:.75;' }, hint) : ''
	]);
	return E('div', {
		'class': 'cbi-section',
		'style': 'padding:12px 14px;border:1px solid rgba(0,0,0,.08);border-radius:8px;' +
			'background:rgba(127,127,127,.04);margin-bottom:14px;'
	}, [ head, body ]);
}

function kvTable(rows) {
	return E('table', { 'class': 'table', 'style': 'width:100%;font-size:12px;' },
		rows.map(function(r) {
			return E('tr', {}, [
				E('td', { 'style': 'width:42%;opacity:.7;padding:2px 6px 2px 0;' }, r[0]),
				E('td', { 'style': 'padding:2px 0;font-family:monospace;' }, r[1])
			]);
		}));
}

function renderOverview(z) {
	if (!z || z.ok === false || typeof z.enabled === 'undefined') {
		return card(_('SEC 状态'), '',
			E('div', { 'style': 'color:#991b1b;font-size:12px;' },
				(z && z.error) ? z.error : _('核未运行，或控制端口未监听。')));
	}

	var dev = z.device || {};
	var tls = z.tls || {};
	var cap = tls.capability || {};
	var sess = z.sessions || {};
	var batch = z.batch || {};
	var dp = z.dataplane || {};

	var stateBits = [
		badge(z.enabled ? _('SEC 已启用') : _('SEC 未启用'), !!z.enabled),
		badge(z.disabled_by_env ? 'CONCORD_ZXSEC=0' : 'CONCORD_ZXSEC 未禁用', !z.disabled_by_env),
		badge(z.ktls_available ? 'kTLS 可用' : 'kTLS 不可用', !!z.ktls_available)
	];

	var devRows = [
		[ _('设备节点'), dev.path || '—' ],
		[ _('ABI / 队列'), (dev.abi_version || '—') + ' / ' + (dev.queue_mode || '—') ],
		[ _('槽位 / 槽大小'), fmtInt(dev.slots) + ' × ' + (dev.slot_kib || 0) + ' KiB' ],
		[ _('Arena'), (dev.arena_kib || 0) + ' KiB' ],
		[ _('会话上限'), fmtInt(dev.max_sessions) ],
		[ _('最小硬件长度'), (dev.min_hw_bytes || 0) + ' B' ],
		[ _('算法位图'), dev.alg_mask || '—' ]
	];

	var tlsRows = [
		[ _('AES 硬解 / 硬加'), (cap.hw_aes_gcm ? _('有') : _('无')) + ' / ' + (cap.cpu_aes ? _('有') : _('无')) ],
		[ _('kTLS 连接'), fmtInt(tls.kernel_connections) ],
		[ _('记录 tx / rx'), fmtInt((tls.records || {}).tx) + ' / ' + fmtInt((tls.records || {}).rx) ],
		[ _('解密失败'), fmtInt(tls.decrypt_errors) ],
		[ _('加密套件顺序'), (tls.cipher_order || []).join(' > ') || (tls.cipher_source || '—') ],
		[ _('AES 优先'), tls.aes_only ? _('是') : _('否') ]
	];

	var sessRows = [
		[ _('活跃会话'), fmtInt(sess.active_sessions) ],
		[ _('累计分配 / 释放'), fmtInt(sess.total_allocated) + ' / ' + fmtInt(sess.total_released) ],
		[ _('aes-128-gcm 分配'), fmtInt(sess.alloc_aes_gcm) ],
		[ _('槽满回落（ENOSPC）'), fmtInt(sess.enospc_fallbacks) ]
	];

	var dirs = [ 'tx', 'rx' ];
	var dpRows = [ E('tr', {}, [
		E('th', { 'style': 'text-align:left;padding:2px 6px 2px 0;' }, _('方向')),
		E('th', { 'style': 'text-align:right;' }, _('设备 op')),
		E('th', { 'style': 'text-align:right;' }, _('设备字节')),
		E('th', { 'style': 'text-align:right;' }, _('软件回落'))
	]) ];

	dirs.forEach(function(d) {
		var cell = (dp.aes_gcm || {})[d] || {};
		var sw = num(cell.sw_ops) + num(cell.sw_fallback_short) + num(cell.sw_fallback_oversize) +
			num(cell.sw_fallback_slot_busy) + num(cell.sw_fallback_closed) + num(cell.sw_fallback_ioctl_err);
		dpRows.push(E('tr', {}, [
			E('td', { 'style': 'padding:2px 6px 2px 0;font-family:monospace;' }, d.toUpperCase()),
			E('td', { 'style': 'text-align:right;font-family:monospace;' }, fmtInt(cell.hw_ops)),
			E('td', { 'style': 'text-align:right;font-family:monospace;' }, fmtBytes(cell.hw_bytes)),
			E('td', { 'style': 'text-align:right;font-family:monospace;' }, fmtInt(sw))
		]));
	});

	var coalesced = num(batch.coalesced_ops);
	var batchNote = coalesced > 0
		? E('div', { 'style': 'font-size:11px;color:#166534;margin-top:6px;' },
			_('合并生效：') + fmtInt(coalesced) + _(' 个 op 被并进 ') + fmtInt(batch.coalesced_batches) + _(' 次 ioctl。'))
		: E('div', { 'style': 'font-size:11px;color:#92400e;margin-top:6px;' },
			_('合并未发生：每次提交都是单独一个 op。记录层一次只驱动一条记录，跨线程合并也就没机会触发。'));

	var batchRows = [
		[ _('提交次数 / op 数'), fmtInt(batch.submits) + ' / ' + fmtInt(batch.total_ops) ],
		[ _('合并批次 / op'), fmtInt(batch.coalesced_batches) + ' / ' + fmtInt(batch.coalesced_ops) ],
		[ _('最大批大小'), fmtInt(batch.max_batch_size) ]
	];

	return E('div', {}, [
		card(_('总览'), '', E('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap;' }, stateBits)),
		card(_('设备'), dev.path || '', kvTable(devRows)),
		card(_('TLS 记录层'), '', kvTable(tlsRows)),
		card(_('会话'), '', kvTable(sessRows)),
		card(_('数据面（aes-128/256-gcm）'), '', E('table', { 'class': 'table', 'style': 'width:100%;font-size:12px;' }, dpRows)),
		card(_('batch 合并'), '', E('div', {}, [ kvTable(batchRows), batchNote ]))
	]);
}

function renderBench() {
	var out = E('tbody', {});
	var busy = false;
	var body = E('div', {}, [
		E('div', { 'style': 'font-size:11px;opacity:.75;margin-bottom:8px;' },
			_('合成记录直接下发设备，绕开记录层：mode 0 = 一次一个 ioctl，mode 1 = 一次 SUBMIT_BATCH，mode 2 = 只跑 arena 拷贝。')),
		E('div', { 'style': 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;' }, [
			benchBtn(_('15 KiB × 1'), 15000, 1, 0),
			benchBtn(_('15 KiB × 8（批）'), 15000, 8, 1),
			benchBtn(_('15 KiB × 64（批）'), 15000, 64, 1),
			benchBtn(_('60 KiB × 1'), 60000, 1, 0),
			benchBtn(_('仅拷贝 15 KiB'), 15000, 1, 2)
		]),
		E('table', { 'class': 'table', 'style': 'width:100%;font-size:12px;' }, [
			E('thead', {}, [ E('tr', {}, [
				E('th', { 'style': 'text-align:left;' }, _('用例')),
				E('th', { 'style': 'text-align:right;' }, _('µs/op')),
				E('th', { 'style': 'text-align:right;' }, _('MB/s')),
				E('th', { 'style': 'text-align:right;' }, _('批大小'))
			]) ]),
			out
		])
	]);

	function benchBtn(label, len, batch, mode) {
		return E('button', {
			'class': 'btn cbi-button cbi-button-action',
			'style': 'font-size:11px;padding:2px 8px;',
			'click': function(ev) {
				if (busy) return;
				busy = true;
				ev.target.disabled = true;
				callBench(len, batch, 200, mode).then(function(r) {
					var tr = E('tr', {}, [
						E('td', {}, label + (r.ok === false ? _('（失败）') : '')),
						E('td', { 'style': 'text-align:right;font-family:monospace;' }, num(r.us_per_op).toFixed(1)),
						E('td', { 'style': 'text-align:right;font-family:monospace;' }, num(r.mb_per_s).toFixed(1)),
						E('td', { 'style': 'text-align:right;font-family:monospace;' }, r.batch || batch)
					]);
					out.appendChild(tr);
					if (r.ok === false)
						ui.addNotification(null, E('p', {}, _('探针失败：') + (r.error || r.errno)));
				}).catch(function(e) {
					ui.addNotification(null, E('p', {}, _('探针请求失败：') + e));
				}).finally(function() {
					busy = false;
					ev.target.disabled = false;
				});
			}
		}, label);
	}

	return card(_('设备探针'), _('每格 200 次'), body);
}

return view.extend({
	load: function() {
		return uci.load('prism').then(function() {
			return callZxsec().catch(function() { return {}; });
		});
	},

	render: function(data) {
		var panel = E('div', {}, [
			renderOverview(data || {}),
			renderBench()
		]);

		poll.add(function() {
			return callZxsec().then(function(z) {
				dom.content(panel.firstChild, renderOverview(z || {}));
			}).catch(function() {});
		}, 10);

		return E([], [
			E('h2', {}, _('Prism · SEC 加速')),
			E('div', { 'class': 'cbi-map-descr' },
				_('ZX279133 SEC 设备的实时状态与探针。页面数据由 prism-ctl 从核的 /zxsec 取回，百分比与回退原因都来自设备计数器本身。')),
			E('div', { 'style': 'margin:8px 0 14px 0;' }, [
				E('button', {
					'class': 'btn cbi-button cbi-button-reload',
					'click': function() {
						callZxsec().then(function(z) {
							dom.content(panel.firstChild, renderOverview(z || {}));
						});
					}
				}, _('刷新')),
				' ',
				E('button', {
					'class': 'btn cbi-button cbi-button-reset',
					'click': function() {
						callReset().then(function() {
							ui.addNotification(null, E('p', {}, _('计数器已复位。')));
						}).catch(function(e) {
							ui.addNotification(null, E('p', {}, _('复位失败：') + e));
						});
					}
				}, _('复位计数'))
			]),
			panel
		]);
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
