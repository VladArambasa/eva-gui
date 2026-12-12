#!/usr/bin/env python3
"""Install or restore Corvo for the current desktop account only."""
import argparse, ast, hashlib, json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path
UUID = 'corvo@local.desktop'
NAME = 'Corvo'
DING = 'ding@rastersoft.com'
HERE = Path(__file__).resolve().parent
HOME = Path.home().resolve()

def local(path):
    p = Path(path).expanduser().resolve()
    if HOME not in p.parents:
        raise RuntimeError(f'Refusing path outside the current home directory: {p}')
    return p

DATA = local(os.environ.get('XDG_DATA_HOME', str(HOME / '.local/share')))
BASE = local(DATA / 'corvo')
THEME = local(HOME / '.themes' / NAME)
EXT = local(DATA / 'gnome-shell/extensions' / UUID)
STATE = BASE / 'restore.json'
CONFIG = local(os.environ.get('XDG_CONFIG_HOME', str(HOME / '.config')))
ICONS = local(DATA / 'icons' / NAME)

def run(*args):
    return subprocess.check_output(args, text=True, stderr=subprocess.PIPE).strip()

def get(schema, key):
    return run('gsettings', 'get', schema, key)

def setval(schema, key, value):
    run('gsettings', 'set', schema, key, value)

def has(schema, key):
    try: return key in run('gsettings','list-keys',schema).splitlines()
    except subprocess.CalledProcessError: return False

def arr(raw):
    return ast.literal_eval(raw.removeprefix('@as ').strip())

def quoted(value):
    return json.dumps(value, ensure_ascii=False)

def write_state(state):
    tmp = STATE.with_suffix('.tmp')
    tmp.write_text(json.dumps(state, indent=2), encoding='utf-8')
    tmp.chmod(0o600)
    tmp.replace(STATE)

def change(state, schema, key, new):
    if not has(schema, key): return
    old = get(schema,key)
    state['settings'].append({'schema':schema,'key':key,'old':old,'new':new})
    write_state(state)
    setval(schema,key,new)
    state['settings'][-1]['new'] = get(schema,key)
    write_state(state)

def hashfile(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def install_css(state, path, source):
    path = local(path)
    if path.exists() and not path.is_file():
        raise RuntimeError(f'Not a regular CSS file: {path}')
    path.parent.mkdir(parents=True, exist_ok=True)
    original = path.read_bytes() if path.exists() else None
    backup = BASE / ('css-backup-' + str(len(state.get('files', []))))
    if original is not None:
        backup.write_bytes(original); backup.chmod(0o600)
    # Existing custom CSS stays first; Corvo overrides it while installed.
    content = (original or b'') + b'\n/* CORVO SYSTEM OVERRIDES */\n' + source.read_bytes()
    entry={'path':str(path), 'backup':str(backup) if original is not None else None,
           'new_hash':hashlib.sha256(content).hexdigest(), 'source':source.name}
    state.setdefault('files', []).append(entry); write_state(state)
    path.write_bytes(content)

def restore(state, force=False):
    failed=[]
    # Disable the extension before deleting its files. Preserve other extensions.
    if state.get('extension'):
        try:
            if shutil.which('gnome-extensions'):
                subprocess.run(['gnome-extensions','disable',UUID],capture_output=True,check=False)
        except OSError: pass
    for s in reversed(state['settings']):
        schema,key=s['schema'],s['key']
        try:
            now=get(schema,key)
            if key in ('enabled-extensions','disabled-extensions') and schema=='org.gnome.shell':
                values=arr(now); old=arr(s['old']); new=arr(s['new'])
                for ext in (UUID, DING):
                    if (ext in old)==(ext in new) or (ext in values)!=(ext in new): continue
                    if ext in old: values.append(ext)
                    else: values=[v for v in values if v!=ext]
                setval(schema,key,repr(values))
            elif force or now==s['new']:
                setval(schema,key,s['old'])
            else: print(f'Kept your later change: {schema} {key}')
        except Exception as e: failed.append(f'{schema} {key}: {e}')
    for item in reversed(state.get('files', [])):
        try:
            path=local(item['path'])
            if not force and (not path.exists() or hashfile(path)!=item['new_hash']):
                # Preserve subsequent edits and retain a copy of the pre-install CSS.
                if item['backup']:
                    dest=path.with_name(path.name+'.pre-corvo-backup')
                    if dest.exists(): raise RuntimeError(f'Backup already exists: {dest}')
                    shutil.copy2(local(item['backup']),local(dest))
                if path.exists():
                    content=path.read_bytes(); marker=b'\n/* CORVO SYSTEM OVERRIDES */\n'
                    if marker in content:
                        # Remove only the exact installed CSS block, including its marker.
                        css=BASE/item.get('source','gtk4.css')
                        block=marker+css.read_bytes() if css.exists() else b''
                        if block and block in content: path.write_bytes(content.replace(block,b'',1))
                        else: print(f'Kept later CSS changes: {path}')
                continue
            if item['backup']: shutil.copy2(local(item['backup']),path)
            elif path.exists(): path.unlink()
        except Exception as e: failed.append(f'{item["path"]}: {e}')
    if failed:
        print('Restore incomplete; backup and files retained:',*failed,sep='\n',file=sys.stderr)
        return False
    for path in (EXT,THEME,ICONS):
        if str(path) in state.get('created',[]):
            shutil.rmtree(local(path),ignore_errors=False) if path.exists() else None
    if BASE.exists(): shutil.rmtree(local(BASE))
    return True

def install():
    if (DATA / 'gnome-shell/extensions/corvo-monitor@local.desktop').exists():
        raise RuntimeError('Uninstall CORVO Monitor first to avoid overlapping desktop monitors.')
    if (DATA / ("terminal" + "61") / "restore.json").exists():
        raise RuntimeError("Restore the previous desktop theme before installing Corvo, to preserve your original settings.")
    if any(p.exists() or p.is_symlink() for p in (BASE,THEME,EXT,ICONS)):
        raise RuntimeError('Corvo or a conflicting directory already exists. Restore first; no existing files were overwritten.')
    version=run('gnome-shell','--version')
    match=re.search(r'(\d+)\.',version)
    if not match: raise RuntimeError(f'Cannot determine GNOME Shell version: {version}')
    major=int(match.group(1))
    if major != 46: raise RuntimeError(f'GNOME {major} is not targeted by this package (46). No changes made.')
    if not has('org.gnome.desktop.interface','gtk-theme') or not has('org.gnome.shell','enabled-extensions'):
        raise RuntimeError('GNOME desktop settings not available.')
    if has('org.gnome.shell','disable-user-extensions') and get('org.gnome.shell','disable-user-extensions')=='true':
        print('User extensions are disabled; the installer will enable them for this account and back up that setting.')
    base_css=next((x for x in [Path('/usr/share/themes/Yaru-dark/gtk-3.0/gtk.css'),Path('/usr/share/themes/Yaru/gtk-3.0/gtk-dark.css')] if x.is_file()),None)
    BASE.mkdir(parents=True,mode=0o700)
    state={'settings':[],'created':[],'extension':False}
    write_state(state)
    try:
        shutil.copy2(HERE/'wallpaper.png',BASE/'wallpaper.png')
        shutil.copy2(HERE/'manage.py',BASE/'manage.py')
        shutil.copy2(HERE/'theme/gtk4.css',BASE/'gtk4.css')
        shutil.copy2(HERE/'theme/overrides.css',BASE/'overrides.css')
        THEME.mkdir(parents=True)
        state['created'].append(str(THEME));write_state(state)
        gtk=THEME/'gtk-3.0';gtk.mkdir()
        base='@import url("'+base_css.as_uri()+'");\n' if base_css else '@import url("resource:///org/gtk/libgtk/theme/Adwaita/gtk-contained-dark.css");\n'
        css=base+(HERE/'theme/overrides.css').read_text()
        (gtk/'gtk.css').write_text(css);(gtk/'gtk-dark.css').write_text(css)
        shutil.copy2(HERE/'theme/index.theme',THEME/'index.theme')
        gtk4=THEME/'gtk-4.0';gtk4.mkdir()
        for name in ('gtk.css','gtk-dark.css'):
            shutil.copy2(HERE/'theme/gtk4.css',gtk4/name)
        # GTK4/libadwaita reads this per-user CSS even when ignoring gtk-theme.
        install_css(state,CONFIG/'gtk-4.0/gtk.css',HERE/'theme/gtk4.css')
        install_css(state,CONFIG/'gtk-3.0/gtk.css',HERE/'theme/overrides.css')
        ICONS.parent.mkdir(parents=True,exist_ok=True)
        ICONS.mkdir();state['created'].append(str(ICONS));write_state(state)
        shutil.copytree(HERE/'icons',ICONS,dirs_exist_ok=True)
        if shutil.which('gtk-update-icon-cache'):
            subprocess.run(['gtk-update-icon-cache','-f','-t',str(ICONS)],capture_output=True,check=False)
        EXT.parent.mkdir(parents=True,exist_ok=True)
        EXT.mkdir(); state['created'].append(str(EXT));write_state(state)
        shutil.copytree(HERE/'shell',EXT,dirs_exist_ok=True)
        iface='org.gnome.desktop.interface'; bg='org.gnome.desktop.background'; shell='org.gnome.shell'
        change(state,iface,'gtk-theme',quoted(NAME))
        change(state,iface,'color-scheme',quoted('prefer-dark'))
        change(state,iface,'icon-theme',quoted(NAME))
        # GNOME Terminal default profile: modify only appearance, never commands.
        term='org.gnome.Terminal.ProfilesList'
        if has(term,'default'):
            profile=ast.literal_eval(get(term,'default'))
            if re.fullmatch(r'[0-9a-fA-F-]{36}',profile):
                ts='org.gnome.Terminal.Legacy.Profile:/org/gnome/terminal/legacy/profiles:/:'+profile+'/'
                for key,val in {'use-theme-colors':'false','background-color':quoted('#080b0c'),
                    'foreground-color':quoted('#ffb34a'),'bold-color-same-as-fg':'true',
                    'palette':repr(['#090b0c','#d9383c','#76d998','#ffb34a','#609bc9','#be83cb','#65d8d1','#e6dac7',
                                    '#4f5252','#ff6262','#a5efb9','#ffd084','#9bcaff','#dda7e6','#9cf4eb','#ffffff'])}.items():
                    change(state,ts,key,val)
        # Do not change unrelated dock behaviour or keybindings.
        change(state,shell,'disable-user-extensions','false')
        if has(iface,'accent-color') and "'red'" in run('gsettings','range',iface,'accent-color'):
            change(state,iface,'accent-color',quoted('red'))
        for k in ('picture-uri','picture-uri-dark'): change(state,bg,k,quoted((BASE/'wallpaper.png').as_uri()))
        change(state,bg,'picture-options',quoted('zoom'))
        state['extension']=True;write_state(state)
        if has(shell,'disabled-extensions'):
            vals=arr(get(shell,'disabled-extensions')); vals=[v for v in vals if v!=UUID]
            if DING not in vals: vals.append(DING)
            change(state,shell,'disabled-extensions',repr(vals))
        vals=arr(get(shell,'enabled-extensions'))
        vals=[v for v in vals if v!=DING]
        if UUID not in vals: vals.append(UUID)
        change(state,shell,'enabled-extensions',repr(vals))
    except BaseException:
        print('Installation interrupted; restoring previous settings.',file=sys.stderr)
        restore(state,force=True)
        raise
    print('After logging back in, run: gnome-extensions enable corvo@local.desktop')
    print(f'Installed for {os.environ.get("USER",HOME.name)} only. Log out and back in to load the GNOME extension.')
    print(f'Restore: python3 "{BASE / "manage.py"}" restore')

def upgrade():
    if (DATA / 'gnome-shell/extensions/corvo-monitor@local.desktop').exists():
        raise RuntimeError('Uninstall CORVO Monitor before upgrading the full theme.')
    if HERE == BASE: raise RuntimeError('Run upgrade.sh from the newly extracted CORVO folder.')
    if not STATE.is_file():
        install(); return
    state=json.loads(STATE.read_text())
    if not restore(state): raise RuntimeError('Previous restore incomplete. See errors above; no new install attempted.')
    install()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['install','upgrade','restore','status'],nargs='?',default='install')
    args=parser.parse_args()
    if os.geteuid()==0 or os.environ.get('SUDO_USER'):
        raise RuntimeError('Do not use sudo or root. Run from the account you want to customize.')
    if args.action in ('install','upgrade') and (not os.environ.get('DBUS_SESSION_BUS_ADDRESS') or 'GNOME' not in os.environ.get('XDG_CURRENT_DESKTOP','').upper()):
        raise RuntimeError('Run in a terminal within the desired GNOME graphical session.')
    if args.action=='restore' and not os.environ.get('DBUS_SESSION_BUS_ADDRESS'):
        raise RuntimeError('No session bus. From a text console run: dbus-run-session -- python3 ~/.local/share/corvo/manage.py restore')
    if args.action=='status':
        print(run('gnome-shell','--version'))
        for schema,key in [('org.gnome.desktop.interface','gtk-theme'),('org.gnome.desktop.interface','icon-theme'),('org.gnome.shell','disable-user-extensions'),('org.gnome.shell','enabled-extensions'),('org.gnome.shell','disabled-extensions')]:
            if has(schema,key): print(f'{key}: {get(schema,key)}')
        print('GTK4 override:',CONFIG/'gtk-4.0/gtk.css', (CONFIG/'gtk-4.0/gtk.css').exists())
        if shutil.which('gnome-extensions'):
            result=subprocess.run(['gnome-extensions','info',UUID],text=True,capture_output=True)
            print(result.stdout or result.stderr)
        return
    if args.action=='restore':
        if not STATE.is_file(): raise RuntimeError('No Corvo backup found for this account.')
        if not restore(json.loads(STATE.read_text())): sys.exit(1)
        print('Previous settings restored. Log out and back in if needed.')
    elif args.action=='upgrade': upgrade()
    else: install()

if __name__=='__main__':
    try: main()
    except (RuntimeError,OSError,subprocess.CalledProcessError,ValueError) as e:
        print(f'Error: {e}',file=sys.stderr);sys.exit(1)
