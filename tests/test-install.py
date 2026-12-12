import importlib.util, tempfile, os, sys, json
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace

def load(p, name):
 spec=importlib.util.spec_from_file_location(name,p/'manage.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
root_path=Path(__file__).resolve().parents[1]
for edition in ('full/Corvo' if (root_path/'shell').is_dir() else 'monitor/Corvo-Monitor',):
 root=root_path
 with tempfile.TemporaryDirectory() as td:
  home=Path(td)/'user';other=Path(td)/'other';home.mkdir();other.mkdir();(other/'sentinel').write_text('untouched')
  with patch.dict(os.environ, {'HOME':str(home),'XDG_DATA_HOME':str(home/'.local/share'),'XDG_CONFIG_HOME':str(home/'.config'),'XDG_CURRENT_DESKTOP':'ubuntu:GNOME','DBUS_SESSION_BUS_ADDRESS':'mock'}):
   m=load(root,'manager_'+edition.split('/')[0]);uid=m.UUID
   shell='org.gnome.shell';iface='org.gnome.desktop.interface';bg='org.gnome.desktop.background'
   settings={(shell,'enabled-extensions'):"['other@local', 'ding@rastersoft.com']",(shell,'disabled-extensions'):"@as []",(shell,'disable-user-extensions'):'false',(iface,'gtk-theme'):"'Yaru'",(iface,'color-scheme'):"'default'",(iface,'icon-theme'):"'Yaru'",(bg,'picture-uri'):"'file:///old.png'",(bg,'picture-uri-dark'):"'file:///old.png'",(bg,'picture-options'):"'zoom'"}
   initial=settings.copy()
   def run(*a):
    if a[0]=='gnome-shell':return 'GNOME Shell 46.0'
    if a[1]=='list-keys':return '\n'.join(k for s,k in settings if s==a[2])
    if a[1]=='get':return settings[a[2],a[3]]
    if a[1]=='set':settings[a[2],a[3]]=a[4];return ''
    raise AssertionError(a)
   m.run=run
   with patch.object(m.shutil,'which',return_value=None):
    if edition.startswith('full'):
     css=home/'.config/gtk-4.0/gtk.css';css.parent.mkdir(parents=True);css.write_text('/* existing */')
     m.install();assert m.EXT.exists();assert uid in settings[shell,'enabled-extensions'];assert m.THEME.exists();assert 'CORVO' in css.read_text();m.upgrade();assert m.EXT.exists();assert m.restore(json.loads(m.STATE.read_text()));assert css.read_text()=='/* existing */';assert not m.EXT.exists();assert settings[iface,'gtk-theme']==initial[iface,'gtk-theme'];assert 'ding@rastersoft.com' in settings[shell,'enabled-extensions']
    else:
     m.install();assert m.EXT.exists();assert uid in settings[shell,'enabled-extensions'];m.upgrade();assert m.EXT.exists();assert all(settings[k]==v for k,v in initial.items() if k[1] not in m.KEYS);settings[shell,'enabled-extensions']="['other@local', 'ding@rastersoft.com', 'later@local', '"+uid+"']";m.uninstall();assert 'later@local' in settings[shell,'enabled-extensions'];assert uid not in settings[shell,'enabled-extensions'];assert not m.EXT.exists();assert not (home/'.themes').exists();assert not (home/'.config').exists()
   assert (other/'sentinel').read_text()=='untouched'
 print(edition,'simulated lifecycle passed')
