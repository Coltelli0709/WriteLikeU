"""Create a new matched pair, using only explicit inputs. Never package user folders."""
import datetime, json, os, re, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parent
OUT=ROOT/'version'
PACKAGE=json.loads((ROOT/'electron/package.json').read_text(encoding='utf-8'))
VERSION=PACKAGE['version']
STATIC="""index.html icon.ico icon.png icon.svg classic.txt common.txt sheets.pdf classic.pdf
ink.js guide.js studio.js learner.js fontkit.js books.js mobile.js navigation.js studio.css""".split()
DESKTOP="""electron/main.js electron/preload.js electron/store.js electron/package.json
electron/server.py app.py sheets.py handwriting.py requirements.txt""".split()
RUNTIME="""chrome_100_percent.pak chrome_200_percent.pak d3dcompiler_47.dll electron.exe
ffmpeg.dll icudtl.dat libEGL.dll libGLESv2.dll LICENSE LICENSES.chromium.html resources.pak
snapshot_blob.bin v8_context_snapshot.bin version vk_swiftshader.dll vk_swiftshader_icd.json vulkan-1.dll""".split()

def run(*args,**kwargs):
    subprocess.run(list(map(str,args)),cwd=ROOT,check=True,**kwargs)

def copy(src,dest):
    if not src.is_file() or src.is_symlink(): raise ValueError(f"Expected a regular file: {src}")
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(src,dest)

def windows(dist,out):
    if (dist/'version').read_text().strip()!=PACKAGE['devDependencies']['electron']:
        raise ValueError("Electron version mismatch")
    for f in RUNTIME:
        copy(dist/f,out/('WriteLikeU.exe' if f=='electron.exe' else f))
    for locale in ['zh-CN','zh-TW','en-US']:
        copy(dist/f'locales/{locale}.pak',out/f'locales/{locale}.pak')
    run('node','electron/icon.mjs',out/'WriteLikeU.exe')
    app=out/'resources/app'
    for f in DESKTOP: copy(ROOT/f,app/Path(f).name)
    for f in STATIC: copy(ROOT/'static'/f,app/'static'/f)

def sign(tools,aligned,result):
    # Private signing material never enters staging. Default key is for local tests only.
    key=os.environ.get('WLU_SIGNING_KEY')
    env=os.environ.copy()
    if key:
        alias=env['WLU_SIGNING_ALIAS']
        if not env.get('WLU_SIGNING_PASSWORD'): raise ValueError('Missing signing password')
    else:
        key=ROOT/'config/android-test.p12'
        alias='wlu-test'
        key.parent.mkdir(exist_ok=True)
        env['WLU_SIGNING_PASSWORD']='android'
        if not key.exists():
            run('keytool','-genkeypair','-storetype','PKCS12','-keystore',key,'-alias',alias,
                '-keyalg','RSA','-keysize',2048,'-validity',10000,'-dname','CN=WriteLikeU Test',
                '-storepass:env','WLU_SIGNING_PASSWORD',env=env)
    signer=tools/'lib/apksigner.jar'
    run('java','-jar',signer,'sign','--ks',key,'--ks-key-alias',alias,
        '--ks-pass','env:WLU_SIGNING_PASSWORD','--v4-signing-enabled','false','--out',result,aligned,env=env)
    run('java','-jar',signer,'verify','--verbose',result)

def android(sdk,tmp,result):
    tools=sdk/'build-tools/36.0.0'
    api=sdk/'platforms/android-36/android.jar'
    aapt=tools/'aapt2.exe'
    source=ROOT/'android'
    a,b,c=map(int,VERSION.split('.'))
    manifest=(source/'AndroidManifest.xml').read_text(encoding='utf8')
    (tmp/'AndroidManifest.xml').write_text(manifest.replace('@CODE@',str(a*1000000+b*1000+c))
       .replace('@VERSION@',VERSION),encoding='utf8')
    copy(ROOT/'static/icon.png',tmp/'res/drawable-nodpi/icon.png')
    for f in STATIC: copy(ROOT/'static'/f,tmp/'assets/static'/f)
    engine=ROOT/'electron/node_modules/mathjax'
    copy(engine/'es5/tex-svg.js',tmp/'assets/static/mathjax.js')
    copy(engine/'LICENSE',tmp/'assets/MathJax-LICENSE.txt')
    run(aapt,'compile','--dir',tmp/'res','-o',tmp/'resources.zip')
    run(aapt,'link','-I',api,'-A',tmp/'assets','--manifest',tmp/'AndroidManifest.xml',
        '-o',tmp/'unsigned.apk',tmp/'resources.zip')
    classes=tmp/'classes'
    classes.mkdir()
    run('javac','-g:none','--release',8,'-encoding','UTF-8','-cp',api,'-d',classes,source/'MainActivity.java')
    run('java','-cp',tools/'lib/d8.jar','com.android.tools.r8.D8','--release','--lib',api,
        '--min-api','26','--output',tmp,*classes.rglob('*.class'))
    with zipfile.ZipFile(tmp/'unsigned.apk') as linked,zipfile.ZipFile(tmp/'complete.apk','w') as z:
        for item in linked.infolist():
            z.writestr(zipfile.ZipInfo(item.filename),linked.read(item),compress_type=item.compress_type)
        z.writestr(zipfile.ZipInfo('classes.dex'),(tmp/'classes.dex').read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
    run(tools/'zipalign.exe','-p','4',tmp/'complete.apk',tmp/'aligned.apk')
    sign(tools,tmp/'aligned.apk',result)

def audit(stage,apk):
    # Compare assets byte for byte and reject unexpected files, including stale build outputs.
    expected={'WriteLikeU/'+('WriteLikeU.exe' if f=='electron.exe' else f) for f in RUNTIME}
    expected.update('WriteLikeU/locales/'+loc+'.pak' for loc in ('zh-CN','zh-TW','en-US'))
    expected.update('WriteLikeU/resources/app/'+Path(f).name for f in DESKTOP)
    expected.update('WriteLikeU/resources/app/static/'+f for f in STATIC)
    expected.add(apk.name)
    archive=stage/f'WriteLikeU-{VERSION}-windows.zip'
    if archive.exists():
        with zipfile.ZipFile(archive) as z:
            if sorted(z.namelist())!=sorted(expected-{apk.name}) or z.testzip() is not None:
                raise ValueError('Windows archive mismatch')
        expected.add(archive.name)
    actual={p.relative_to(stage).as_posix() for p in stage.rglob('*') if p.is_file()}
    if actual!=expected: raise ValueError(f'Unexpected release content: {actual^expected}')
    with zipfile.ZipFile(apk) as package:
        for f in package.namelist():
            if not (f in {'resources.arsc','AndroidManifest.xml','classes.dex','assets/MathJax-LICENSE.txt',
                        'assets/static/mathjax.js'} or f in ['assets/static/'+s for s in STATIC]
                    or re.fullmatch(r'res/drawable-nodpi[^/]*/icon.png|META-INF/[^/]+\.(MF|SF|RSA|EC|DSA)',f)):
                raise ValueError('Unexpected APK asset '+f)
        for f in STATIC:
            if package.read('assets/static/'+f)!=(stage/'WriteLikeU/resources/app/static'/f).read_bytes():
                raise ValueError('Version skew: '+f)
    for name in DESKTOP+['static/'+f for f in STATIC]:
        data=(ROOT/name).read_bytes()
        for path in (ROOT,Path.home()):
            if str(path).encode().lower() in data.lower() or path.as_posix().encode().lower() in data.lower():
                raise ValueError('Local path in '+name)

def package_windows(stage,apk):
    audit(stage,apk)
    with zipfile.ZipFile(stage/f'WriteLikeU-{VERSION}-windows.zip','x',
                         compression=zipfile.ZIP_DEFLATED,compresslevel=4) as z:
        for file in sorted((stage/'WriteLikeU').rglob('*')):
            if file.is_file():
                z.write(file,file.relative_to(stage).as_posix())
    audit(stage,apk)

def build(dist,sdk):
    if not re.fullmatch(r'\d{1,3}\.\d{1,3}\.\d{1,3}',VERSION): raise ValueError('Invalid version')
    if not (dist/'electron.exe').is_file():raise ValueError('Run npm ci --prefix electron or supply -ElectronDist')
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT,prefix='.build-') as workspace:
        work=Path(workspace)
        stage=work/'pair'
        name='WriteLikeU-'+VERSION+('' if os.environ.get('WLU_SIGNING_KEY') else '-test')+'.apk'
        windows(dist,stage/'WriteLikeU')
        android(sdk,work,stage/name)
        package_windows(stage,stage/name)
        target=OUT/VERSION
        if target.exists():target=OUT/(VERSION+datetime.datetime.now().strftime('-%Y%m%d-%H%M%S-%f'))
        stage.rename(target)
        print('Verified paired release:',target)

if __name__=='__main__':
    build(*(Path(p).resolve() for p in sys.argv[1:]))

