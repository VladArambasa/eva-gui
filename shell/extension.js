import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {appendSample, traceGeometry, PLOT_WIDTH, PLOT_HEIGHT} from './graphs.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
export default class Corvo extends Extension {
    enable() {
        this._panel = Main.panel;
        this._panel.add_style_class_name('corvo-panel');
        this._launcher = new PanelMenu.Button(0.0, 'CORVO', false);
        this._launcher.add_style_class_name('corvo-launcher');
        this._launcher.add_child(new St.Label({text: 'CORVO  /  OPS', y_align: Clutter.ActorAlign.CENTER}));
        const heading = new PopupMenu.PopupMenuItem('01 / OPERATIONS', {reactive: false});
        heading.label.add_style_class_name('corvo-menu-heading');
        this._launcher.menu.addMenuItem(heading);
        const apps = [
            ['FILES', ['org.gnome.Nautilus.desktop']],
            ['TERMINAL', ['org.gnome.Terminal.desktop','org.gnome.Console.desktop','org.gnome.Ptyxis.desktop']],
            ['SYSTEM SETTINGS', ['org.gnome.Settings.desktop','gnome-control-center.desktop']],
            ['SYSTEM MONITOR', ['org.gnome.SystemMonitor.desktop','gnome-system-monitor.desktop']],
            ['WEB', ['firefox.desktop','firefox_firefox.desktop','org.mozilla.firefox.desktop','chromium.desktop']],
        ];
        for (const [label, ids] of apps) {
            let app = null;
            for (const id of ids) {app = Shell.AppSystem.get_default().lookup_app(id); if (app) break;}
            if (!app) continue;
            const item = new PopupMenu.PopupMenuItem(label);
            item.connect('activate', () => app.activate());
            this._launcher.menu.addMenuItem(item);
        }
        const all = new PopupMenu.PopupMenuItem('ALL APPLICATIONS');
        all.connect('activate', () => Main.overview.show());
        this._launcher.menu.addMenuItem(all);
        this._launcher.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const status = new PopupMenu.PopupMenuItem('02 / SYSTEM STATUS', {reactive: false});
        status.label.add_style_class_name('corvo-menu-heading');
        this._launcher.menu.addMenuItem(status);
        this._telemetry = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._telemetry.label.add_style_class_name('corvo-telemetry');
        this._launcher.menu.addMenuItem(this._telemetry);
        this._launcher.menu.connect('open-state-changed', (_menu, open) => {if (open) this._status();});
        Main.panel.addToStatusArea('corvo-operations', this._launcher, 0, 'left');
        this._indicator = new PanelMenu.Button(0.0, 'Corvo clock', false);
        this._indicator.add_style_class_name('corvo-indicator');
        const box = new St.BoxLayout({style_class: 'corvo-clock'});
        this._icons = [];
        this._last = [];
        for (let i=0; i<8; i++) {
            const icon = new St.Icon({icon_size: 22, style_class: (i===2 || i===5) ? 'corvo-colon' : 'corvo-digit'});
            box.add_child(icon);
            this._icons.push(icon);
        }
        this._indicator.add_child(box);
        this._date = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._indicator.menu.addMenuItem(this._date);
        this._indicator.menu.addMenuItem(new PopupMenu.PopupMenuItem('CORVO / LOCAL SESSION', {reactive: false}));
        Main.panel.addToStatusArea('corvo-clock', this._indicator, 0, 'right');
        // A telemetry failure must not take down the clock or launcher.
        try { this._startDesktop(); } catch (e) {
            logError(e, 'CORVO desktop monitor initialization');
            this._stopDesktop();
        }
        this._tick();
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {this._tick(); return GLib.SOURCE_CONTINUE;});
    }
    _startDesktop() {
        this._deskGroup = Main.layoutManager._backgroundGroup;
        if (!this._deskGroup) throw new Error('GNOME background group unavailable');
        this._desk = new St.BoxLayout({vertical: true, style_class: 'corvo-hud', reactive: false, width: 420});
        this._deskGroup.add_child(this._desk);
        this._desk.add_child(new St.Label({text: 'SYSTEM / MONITOR', style_class: 'corvo-hud-title'}));
        this._desk.add_child(new St.Label({text: '01  /  LOCAL TIME', style_class: 'corvo-hud-heading'}));
        this._deskTime = this._hudDigits(this._desk, 48);
        this._deskDate = new St.Label({style_class: 'corvo-hud-sub'});
        this._desk.add_child(this._deskDate);
        this._desk.add_child(new St.Label({text: '02  /  POWER SUPPLY', style_class: 'corvo-hud-heading'}));
        this._battery = this._hudMeter('BATTERY', 'power');
        this._powerState = new St.Label({text: 'POWER DATA / PENDING', style_class: 'corvo-hud-sub'});
        this._desk.add_child(this._powerState);
        this._enduranceTitle = new St.Label({text: 'ESTIMATED TIME REMAINING', style_class: 'corvo-hud-small'});
        this._desk.add_child(this._enduranceTitle);
        this._endurance = this._hudDigits(this._desk, 40);
        this._desk.add_child(new St.Label({text: '03  /  SYSTEM LOAD', style_class: 'corvo-hud-heading'}));
        this._desk.add_child(new St.Label({text: 'LIVE TRACE / 60 SEC / 1 SEC SAMPLE', style_class:'corvo-trace-caption'}));
        this._cpu = this._hudGraph('CPU', 'cpu', [0,1,1]);
        this._ram = this._hudGraph('MEMORY', 'ram', [1,0.12,0.85]);
        this._disk = this._hudGraph('SYSTEM DISK', 'disk', [.3,1,.25]);
        this._details = new St.Label({text: ' ', style_class: 'corvo-hud-sub'});
        this._desk.add_child(this._details);
        this._desk.add_child(new St.Label({text: '04  /  DATA TRANSFER', style_class: 'corvo-hud-heading'}));
        this._network = new St.Label({text: 'RX --   /   TX --', style_class: 'corvo-hud-net'});
        this._desk.add_child(this._network);
        this._uptime = new St.Label({text: 'UPTIME --', style_class: 'corvo-hud-sub'});
        this._desk.add_child(this._uptime);
        this._hudPrevious = {};
        this._hudPower = null;
        this._hudCancel = new Gio.Cancellable();
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null,
            'org.freedesktop.UPower', '/org/freedesktop/UPower/devices/DisplayDevice',
            'org.freedesktop.UPower.Device', this._hudCancel, (_o, result) => {
                try {
                    const proxy = Gio.DBusProxy.new_for_bus_finish(result);
                    if (this._desk && this._hudCancel && !this._hudCancel.is_cancelled()) this._hudPower = proxy;
                } catch (_e) { /* unavailable power data stays unknown */ }
            });
        this._deskMonitor = Main.layoutManager.connect('monitors-changed', () => this._placeDesktop());
        this._deskRaise = this._deskGroup.connect('child-added', (_g, actor) => {
            if (actor !== this._desk && this._desk) this._deskGroup.set_child_above_sibling(this._desk, null);
        });
        this._deskVisible = true;
        const toggle = new PopupMenu.PopupMenuItem('HIDE DESKTOP MONITOR');
        toggle.connect('activate', () => {
            this._deskVisible = !this._deskVisible;
            this._desk.visible = this._deskVisible;
            toggle.label.text = this._deskVisible ? 'HIDE DESKTOP MONITOR' : 'SHOW DESKTOP MONITOR';
        });
        this._launcher.menu.addMenuItem(toggle);
        this._placeDesktop();
        try { this._hudSample(); } catch (e) { logError(e, 'CORVO telemetry sample'); }
        this._deskTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (this._deskVisible) { try { this._hudSample(); } catch (e) { logError(e, 'CORVO telemetry sample'); } }
            return GLib.SOURCE_CONTINUE;
        });
    }
    _placeDesktop() {
        if (!this._desk) return;
        const mon = Main.layoutManager.primaryMonitor;
        if (!mon) return;
        const width = 420;
        const height = this._desk.get_preferred_height(width)[1];
        const scale = Math.min(1, (mon.width - 80) / width, (mon.height - 100) / Math.max(1, height));
        this._desk.set_scale(Math.max(0.35,scale), Math.max(0.35,scale));
        this._desk.set_position(Math.round(mon.x + mon.width - width*Math.max(0.35,scale) - 30), mon.y + 52);
    }
    _hudDigits(parent, size) {
        const box = new St.BoxLayout({style_class: 'corvo-hud-digits'});
        const icons = [], blank = [];
        for (let i=0; i<8; i++) {
            const colon = i===2 || i===5;
            const w = Math.round(size*(colon ? 0.25 : 0.60));
            const slot = new St.Widget({layout_manager: new Clutter.BinLayout(), width:w, height:size});
            const icon = new St.Icon({icon_size:size, width:w, height:size});
            const dash = new St.Label({text:'–', style_class:'corvo-hud-dash', x_align:Clutter.ActorAlign.CENTER,y_align:Clutter.ActorAlign.CENTER});
            slot.add_child(icon); slot.add_child(dash); box.add_child(slot);
            icons.push(icon); blank.push(dash);
        }
        parent.add_child(box);
        const out = {icons, blank, last:null}; this._hudSetDigits(out,'--:--:--'); return out;
    }
    _hudSetDigits(out, text) {
        if (!out || out.last===text) return;
        for (let i=0; i<8; i++) {
            const c=text[i];
            if (out.last && out.last[i]===c) continue;
            out.blank[i].visible = c==='-'; out.icons[i].visible = c!=='-';
            if (c!=='-') out.icons[i].gicon=new Gio.FileIcon({file:Gio.File.new_for_path(this.path+'/digits/'+(c===':'?'colon':c)+'.png')});
        }
        out.last=text;
    }
    _hudMeter(name, cls) {
        const row = new St.BoxLayout({style_class:'corvo-hud-meter-row'});
        row.add_child(new St.Label({text:name, style_class:'corvo-hud-small', x_expand:true}));
        const label=new St.Label({text:'--', style_class:'corvo-hud-value'}); row.add_child(label); this._desk.add_child(row);
        const bar=new St.BoxLayout({style_class:'corvo-hud-bar'}); const segments=[];
        for (let i=0;i<24;i++) {const seg=new St.Widget({style_class:'corvo-hud-segment', x_expand:true, height:9}); bar.add_child(seg);segments.push(seg);}
        this._desk.add_child(bar);
        return {label, segments, cls};
    }
    _hudGraph(name, cls, color) {
        const row = new St.BoxLayout({style_class:'corvo-hud-meter-row'});
        row.add_child(new St.Label({text:name, style_class:'corvo-hud-small', x_expand:true}));
        const label=new St.Label({text:'--', style_class:'corvo-hud-value'});
        row.add_child(label); this._desk.add_child(row);
        const plot = new St.BoxLayout({style_class:'corvo-trace-container'});
        const axis = new St.BoxLayout({vertical:true, style_class:'corvo-trace-axis'});
        for (const tick of ['100','75','50','25','0']) {
            axis.add_child(new St.Label({text:tick, y_expand:true, y_align:Clutter.ActorAlign.CENTER, x_align:Clutter.ActorAlign.END}));
        }
        plot.add_child(axis);
        const graph = new St.Widget({width:PLOT_WIDTH, height:PLOT_HEIGHT,
            layout_manager:new Clutter.FixedLayout(), clip_to_allocation:true,
            reactive:false, style_class:'corvo-trace'});
        const samples=[], lines=[];
        const rgb=color.map(v=>Math.round(v*255)).join(',');
        // Static grid drawn with ordinary actors, independent of sampling.
        const grid=(x,y,w,h,major)=>{
            const actor=new St.Widget({style: `background-color: ${major?'#31633d':'#142c20'};`,reactive:false});
            graph.add_child(actor); actor.set_position(x,y); actor.set_size(w,h);
        };
        for(let i=0;i<=12;i++) grid(Math.round(4+(PLOT_WIDTH-8)*i/12),4,1,PLOT_HEIGHT-8,i%3===0);
        for(let i=0;i<=4;i++) grid(4,Math.round(4+(PLOT_HEIGHT-8)*i/4),PLOT_WIDTH-8,1,true);
        // Reuse a bounded pool of actors: no allocation per sample.
        for(let i=0;i<120;i++) {
            const line=new St.Widget({style:`background-color: rgb(${rgb});`,reactive:false,visible:false});
            line.set_pivot_point(0,0.5); graph.add_child(line); lines.push(line);
        }
        const dot=new St.Widget({style:`background-color: rgb(${rgb});`,width:5,height:5,reactive:false,visible:false});
        graph.add_child(dot);
        const waiting=new St.Label({text:'ACQUIRING SIGNAL',style_class:'corvo-trace-wait'});
        graph.add_child(waiting);waiting.set_position(10,8);
        plot.add_child(graph);this._desk.add_child(plot);
        return {label, graph, samples, lines, dot, waiting, cls};
    }
    _renderGraph(meter) {
        const {segments,dot}=traceGeometry(meter.samples);
        for(let i=0;i<meter.lines.length;i++) {
            const actor=meter.lines[i], segment=segments[i];
            if(!segment){actor.hide();continue;}
            actor.set_position(segment.x,segment.y-1);
            actor.set_size(Math.max(1,segment.length+0.6),2);
            actor.set_rotation_angle(Clutter.RotateAxis.Z_AXIS,segment.angle);
            actor.show();
        }
        if(dot){meter.dot.set_position(dot.x-2.5,dot.y-2.5);meter.dot.show();}
        else meter.dot.hide();
        meter.waiting.visible=!dot;
        meter.waiting.text=meter.samples.length>1?'SIGNAL UNAVAILABLE':'ACQUIRING SIGNAL';
    }
    _hudMeterSet(meter, pct, text) {
        const valid=Number.isFinite(pct); const value=valid?Math.max(0,Math.min(100,pct)):0;
        meter.label.text=text || (valid?Math.round(value)+'%':'--');
        const alarm=valid && (meter.cls==='power'?value<=15:value>=90);
        if (meter.graph) {
            meter.label.style_class='corvo-hud-value'+(alarm?' corvo-trace-alarm':'');
            appendSample(meter.samples,valid?value:NaN,GLib.get_monotonic_time()/1000000);
            try {this._renderGraph(meter);}
            catch(e) {meter.waiting.text='TRACE ERROR / SEE SYSTEM LOG';meter.waiting.show();
                if(!meter.errorLogged){logError(e,'CORVO graph '+meter.cls);meter.errorLogged=true;}}
            return;
        }
        const tone=alarm?'alarm':meter.cls;
        for (let i=0;i<meter.segments.length;i++) meter.segments[i].style_class='corvo-hud-segment'+(i<Math.round(value*meter.segments.length/100)?' corvo-hud-'+tone:'');
    }
    _hudRead(path) {
        try { const [ok,bytes]=GLib.file_get_contents(path); return ok?new TextDecoder().decode(bytes).trim():''; } catch (_e) {return '';}
    }
    _hudProp(name) {
        try {return this._hudPower?.get_cached_property(name)?.deep_unpack();} catch (_e) {return undefined;}
    }
    _hudDuration(seconds) {
        if (!Number.isFinite(seconds)||seconds<=0||seconds>=360000) return '--:--:--';
        const n=Math.floor(seconds), p=x=>String(x).padStart(2,'0');
        return p(Math.floor(n/3600))+':'+p(Math.floor(n/60)%60)+':'+p(n%60);
    }
    _hudSample() {
        const prev=this._hudPrevious;
        const cpu=this._hudRead('/proc/stat').split('\n')[0].split(/\s+/).slice(1,9).map(Number);
        let usage=NaN;
        if (cpu.length>=8&&cpu.every(Number.isFinite)) {
            const total=cpu.reduce((a,b)=>a+b,0), idle=cpu[3]+cpu[4];
            if (prev.cpu && total>prev.cpu.total && idle>=prev.cpu.idle) usage=100*(1-(idle-prev.cpu.idle)/(total-prev.cpu.total));
            prev.cpu={total,idle};
        }
        this._hudMeterSet(this._cpu,usage);
        const mem=this._hudRead('/proc/meminfo');
        const mt=Number(mem.match(/^MemTotal:\s+(\d+)/m)?.[1]), ma=Number(mem.match(/^MemAvailable:\s+(\d+)/m)?.[1]);
        const used=mt-ma, gib=k=>(k/1048576).toFixed(1);
        this._hudMeterSet(this._ram,mt>0?100*used/mt:NaN,mt>0&&Number.isFinite(used)?Math.round(100*used/mt)+'%  /  '+gib(used)+' / '+gib(mt)+' GiB':null);
        let disk=NaN, free='--';
        try {const f=Gio.File.new_for_path('/').query_filesystem_info('filesystem::size,filesystem::free',null);
            const size=f.get_attribute_uint64('filesystem::size'), available=f.get_attribute_uint64('filesystem::free');
            if (size>0) {disk=100*(size-available)/size;free=(available/1073741824).toFixed(1)+' GiB FREE';}
        } catch (_e) {}
        this._hudMeterSet(this._disk,disk); this._details.text='ROOT / '+free;
        const present=this._hudProp('IsPresent'), pct=this._hudProp('Percentage'), state=this._hudProp('State');
        const power=Number(this._hudProp('EnergyRate'));
        this._hudMeterSet(this._battery,present===true?Number(pct):NaN,present===false?'NO BATTERY':null);
        const modes={1:'CHARGING',2:'BATTERY POWER',3:'EMPTY',4:'FULLY CHARGED',5:'CHARGE PENDING',6:'DISCHARGE PENDING'};
        this._powerState.text=present===false?'MAINS / NO BATTERY DETECTED':present===true?(modes[state]||'POWER STATE UNKNOWN')+((state===1||state===2)&&Number.isFinite(power)&&power>0?'  /  '+power.toFixed(1)+' W':''):'POWER DATA UNAVAILABLE';
        this._enduranceTitle.text=state===1?'ESTIMATED TIME TO FULL':state===2?'ESTIMATED TIME REMAINING':'BATTERY ENDURANCE / NOT APPLICABLE';
        this._hudSetDigits(this._endurance,this._hudDuration(present===true&&state===1?Number(this._hudProp('TimeToFull')):present===true&&state===2?Number(this._hudProp('TimeToEmpty')):NaN));
        let rx=0,tx=0,count=0;
        for (const line of this._hudRead('/proc/net/dev').split('\n').slice(2)) {
            const [iface,values]=line.split(':'); if(!values||iface.trim()==='lo') continue;
            const n=values.trim().split(/\s+/).map(Number); if(n.length<16||!Number.isFinite(n[0])||!Number.isFinite(n[8])) continue;
            rx+=n[0];tx+=n[8];count++;
        }
        const time=GLib.get_monotonic_time()/1000000;
        const rate=n=>n>=1048576?(n/1048576).toFixed(1)+' MiB/s':(n/1024).toFixed(0)+' KiB/s';
        const delta=prev.net?time-prev.net.time:0;
        this._network.text=count&&prev.net&&delta>0&&rx>=prev.net.rx&&tx>=prev.net.tx?'RX '+rate((rx-prev.net.rx)/delta)+'  /  TX '+rate((tx-prev.net.tx)/delta):'RX --   /   TX --';
        prev.net=count?{rx,tx,time}:null;
        const up=Number(this._hudRead('/proc/uptime').split(' ')[0]);
        this._uptime.text=Number.isFinite(up)&&up>0?'UPTIME '+Math.floor(up/86400)+'D '+String(Math.floor(up/3600)%24).padStart(2,'0')+'H '+String(Math.floor(up/60)%60).padStart(2,'0')+'M':'UPTIME --';
    }
    _stopDesktop() {
        if (this._deskTimer) {GLib.source_remove(this._deskTimer);this._deskTimer=0;}
        if (this._hudCancel) {this._hudCancel.cancel();this._hudCancel=null;}
        if (this._deskMonitor) {Main.layoutManager.disconnect(this._deskMonitor);this._deskMonitor=0;}
        if (this._deskRaise) {this._deskGroup.disconnect(this._deskRaise);this._deskRaise=0;}
        if (this._desk) {this._desk.destroy();this._desk=null;}
        this._deskTime=null;this._deskDate=null;this._hudPower=null;this._deskGroup=null;
    }
    _status() {
        try {
            const [ok, bytes] = GLib.file_get_contents('/proc/meminfo');
            if (!ok) return;
            const data = new TextDecoder().decode(bytes);
            const total = Number(data.match(/MemTotal:\s+(\d+)/)[1]);
            const available = Number(data.match(/MemAvailable:\s+(\d+)/)[1]);
            this._telemetry.label.text = 'MEM ' + Math.round(100*(total-available)/total) + '%  /  LOCAL SESSION';
        } catch (_e) { this._telemetry.label.text = 'LOCAL SESSION / ACTIVE'; }
    }
    _tick() {
        const now = GLib.DateTime.new_now_local();
        const time = now.format('%H:%M:%S');
        if (this._deskTime) {this._hudSetDigits(this._deskTime,time);this._deskDate.text=now.format('%Y-%m-%d  /  %Z');}
        for (let i=0; i<8; i++) {
            if (this._last[i] === time[i]) continue;
            const file = time[i] === ':' ? 'colon' : time[i];
            this._icons[i].gicon = new Gio.FileIcon({file: Gio.File.new_for_path(this.path + '/digits/' + file + '.png')});
            this._last[i] = time[i];
        }
        this._date.label.text = now.format('%A, %d %B %Y / %Z');
        this._indicator.accessible_name = 'Local time ' + time;
    }
    disable() {
        this._stopDesktop();
        if (this._timer) {GLib.source_remove(this._timer); this._timer = 0;}
        if (this._indicator) {this._indicator.destroy(); this._indicator = null;}
        if (this._launcher) {this._launcher.destroy(); this._launcher = null;}
        this._telemetry = null;
        if (this._panel) {this._panel.remove_style_class_name('corvo-panel'); this._panel = null;}
        this._icons = null;
        this._last = null;
        this._date = null;
    }
}
