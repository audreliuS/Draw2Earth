"""Bundle local resources from known, pinned inputs. Images are native equirectangular satellite products."""
import tarfile, shutil, urllib.request, re, pathlib
D=pathlib.Path('dist')
C=pathlib.Path('../earth-cache')
C.mkdir(exist_ok=True)
urls={
'day4':'https://raw.githubusercontent.com/vasturiano/three-globe/master/example/img/earth-blue-marble.jpg',
'night4':'https://raw.githubusercontent.com/vasturiano/three-globe/master/example/img/earth-night.jpg',
'font':'https://raw.githubusercontent.com/google/fonts/main/ofl/manrope/Manrope%5Bwght%5D.ttf',
'manrope.license':'https://raw.githubusercontent.com/google/fonts/main/ofl/manrope/OFL.txt',
'icons':'https://registry.npmjs.org/lucide-static/-/lucide-static-0.511.0.tgz'}
for name,url in urls.items():
 if not (C/name).exists(): urllib.request.urlretrieve(url,C/name)
for name,target in [('day4','day.jpg'),('night4','night.jpg'),('manrope.license','manrope.txt')]:
 shutil.copy(C/name,D/target)
shutil.copy(C/"font",D/"manrope.ttf")
symbols=[]
with tarfile.open(C/'icons','r:gz') as t:
 (D/'lucide.txt').write_bytes(t.extractfile('package/LICENSE').read())
 for name in 'pencil infinity pencil-line pen-tool minus circle square triangle star spline eraser undo-2 redo-2 trash-2 scan-line image image-plus upload sliders-horizontal chevron-down chevron-up chevron-right chevron-left x search globe globe-2 earth map map-pin locate-fixed locate crosshair navigation route sparkles heart share-2 copy languages book-open circle-help layers maximize minimize rotate-cw rotate-ccw flip-horizontal scaling zoom-in zoom-out plus check check-check bookmark bookmarks list-filter mountain waves mouse-pointer-2 mouse-pointer-click fullscreen panel-left-close blend columns-2 eye eye-off focus ruler clock-3 info target scan scan-search loader-circle lightbulb map-pinned satellite scan-eye compass activity panel-top-open grip-horizontal external-link link download shuffle footprint footprints bike car refresh-cw land-plot fold-horizontal waypoints shapes redo corner-up-left menu list arrow-up-right move move-3d audio-waveform paintbrush circle-dashed badge-info radar telescope wand-sparkles circle-dot expand wind file-image settings-2 circle-check chevrons-up-down'.split():
  try:svg=t.extractfile('package/icons/'+name+'.svg').read().decode()
  except KeyError:
   print('skipped',name)
   continue
  symbols.append('<symbol viewBox="0 0 24 24" id="'+name+'">'+re.split(r'>\s*',svg.split('<svg')[1],maxsplit=1)[1].split('</svg>')[0]+'</symbol>')
(D/'icons.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg">'+''.join(symbols)+'</svg>')
