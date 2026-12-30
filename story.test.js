import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeSample, sampleBytes, traceByte, reveal } from './story.js'

test('the sender shows UTF-8 bytes and limits the animated preview to eight', () => {
  assert.deepEqual(encodeSample('Aé'),{count:3,prefix:['41','C3','A9']})
  assert.equal(encodeSample('😀').count,4)
  assert.equal(encodeSample('123456789').prefix.length,8)
  assert.deepEqual(encodeSample(''),{count:0,prefix:[]})
})

test('each sample byte survives the red-channel illustration in order', () => {
  assert.equal(traceByte(0).bits,'10001111')
  for (const [index,value] of sampleBytes.entries()) {
    const trace = traceByte(index)
    assert.equal(trace.extracted.length,8)
    assert.equal(trace.restored,value)
    trace.red.forEach((channel,i)=>{
      assert.ok(Math.abs(channel-trace.original[i])<=1)
      assert.equal(channel%2,Number(trace.bits[i]))
    })
  }
})

test('only the matching demo key reveals the current message', () => {
  const text='Meet me at 7 PM.'
  assert.equal(reveal(text,true).message,text)
  assert.equal(reveal(text,false).status,'Verification failed')
  assert.doesNotMatch(reveal(text,false).message,/Meet me/)
  assert.equal(reveal('',true).status,'Empty message')
})

test('Android launch targets the companion and falls back to its setup guide', async () => {
  const {readFile} = await import('node:fs/promises')
  const read = path => readFile(new URL(path,import.meta.url),'utf8')
  const [html,manifest,gradle] = await Promise.all([
    read('./index.html'), read('./android/src/main/AndroidManifest.xml'), read('./android/build.gradle')
  ])
  const intent = html.match(/href="intent:\/\/(\w+)#Intent;scheme=([\w.]+);package=([\w.]+);S.browser_fallback_url=([^;]+);end"/)
  assert.ok(intent)
  const [,host,scheme,app,guide] = intent
  assert.ok(manifest.includes(`android:scheme="${scheme}" android:host="${host}"`))
  assert.ok(gradle.includes(`applicationId '${app}'`))
  assert.equal(decodeURIComponent(guide),'https://github.com/chethan-9817/_cifraado_/tree/feature/companion/android')
  assert.ok(html.includes(`href="${decodeURIComponent(guide)}"`))
})

test('the introduction offers the local laptop workspace alongside Android', async () => {
  const {readFile} = await import('node:fs/promises')
  const html = await readFile(new URL('./index.html',import.meta.url),'utf8')
  assert.match(html,/id="laptop-open" href="http:\/\/127\.0\.0\.1:4173\/app"/)
  assert.match(html,/id="android-open"/)
})
