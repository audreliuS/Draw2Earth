'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { checker, installer } = require('./updates.cjs')
const file = {url:'Draw2Earth-Setup-1.1.0-x64.exe',sha512:Buffer.alloc(64).toString('base64'),size:72000000}
const info = {version:'1.1.0',files:[file]}
function fixture(answers = [], result = { isUpdateAvailable:true,updateInfo:info }) {
  const calls = []
  const u = Object.assign(new EventEmitter(), {
    async checkForUpdates(){calls.push('check');return result},
    async downloadUpdate(){calls.push('fetch')},
    quitAndInstall(){calls.push('quit')}
  })
  const check = checker(u, async kind => {calls.push(kind);return answers.shift()}, ()=>true, ()=>{})
  return { u,calls,check }
}
test('only a stable release with one expected installer and SHA-512 is eligible', () => {
  assert.equal(installer(info),file)
  for (const change of [{url:'https://example.org/x.exe'}, {url:'../bad.exe'}, {sha512:'bad'}, {size:0}])
    assert.equal(installer({...info,files:[{...file,...change}]}),null)
  assert.equal(installer({...info,files:[file,file]}),null)
  assert.equal(installer({...info,version:'1.1.0-beta'}),null)
})
test('download and restart require separate approvals, overlapping checks are ignored', async () => {
  for (const [a,b] of [[false,false],[true,false],[true,true]]) {
    const {u,calls,check}=fixture([a,b])
    assert.equal(u.autoDownload,false)
    assert.equal(u.autoInstallOnAppQuit,false)
    assert.equal(u.disableWebInstaller,true)
    await Promise.all([check(),check()])
    assert.deepEqual(calls,['check','download',...(a?['fetch','install']:[]),...(b?['quit']:[])])
  }
})
test('offline launch is quiet, explicit checks explain failures, failed downloads never restart', async () => {
  const {u,calls,check}=fixture([true])
  u.downloadUpdate=async()=>{throw Error('checksum mismatch')}
  await check()
  assert.deepEqual(calls,['check','download','failed'])
  calls.length=0
  u.checkForUpdates=async()=>{throw Error('offline')}
  await check()
  assert.deepEqual(calls,[])
  await check(true)
  assert.deepEqual(calls,['failed'])
})
test('the current release only triggers a message on manual checks',async()=>{
  const {calls,check}=fixture([],{isUpdateAvailable:false})
  await check()
  await check(true)
  assert.deepEqual(calls,['check','check','current'])
})
