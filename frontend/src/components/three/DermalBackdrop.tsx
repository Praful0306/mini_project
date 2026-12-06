import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { ThemeMode } from '@/lib/theme'
import { cn } from '@/lib/utils'

interface DermalBackdropProps {
  variant?: 'login' | 'ambient'
  theme?: ThemeMode
  className?: string
}

function createGlowSpriteTexture(isDark: boolean): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  if (isDark) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
    grad.addColorStop(0.14, 'rgba(255, 255, 255, 0.96)')
    grad.addColorStop(0.32, 'rgba(248, 250, 252, 0.65)')
    grad.addColorStop(0.62, 'rgba(226, 232, 240, 0.24)')
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  } else {
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.68)')
    grad.addColorStop(0.42, 'rgba(15, 118, 110, 0.24)')
    grad.addColorStop(1, 'rgba(15, 118, 110, 0)')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)

  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function createStarSparkleTexture(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 28)
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
  grad.addColorStop(0.12, 'rgba(255, 255, 255, 0.96)')
  grad.addColorStop(0.32, 'rgba(241, 245, 249, 0.42)')
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)

  // Subtle Geneva optical starlight crossflare in pure white
  ctx.save()
  ctx.translate(32, 32)
  const hFlare = ctx.createLinearGradient(-26, 0, 26, 0)
  hFlare.addColorStop(0, 'rgba(255, 255, 255, 0)')
  hFlare.addColorStop(0.5, 'rgba(255, 255, 255, 0.72)')
  hFlare.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = hFlare
  ctx.fillRect(-26, -0.75, 52, 1.5)

  const vFlare = ctx.createLinearGradient(0, -26, 0, 26)
  vFlare.addColorStop(0, 'rgba(255, 255, 255, 0)')
  vFlare.addColorStop(0.5, 'rgba(255, 255, 255, 0.72)')
  vFlare.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = vFlare
  ctx.fillRect(-0.75, -26, 1.5, 52)
  ctx.restore()

  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

export function DermalBackdrop({
  variant = 'ambient',
  theme = 'dark',
  className,
}: DermalBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reducedMotion = motionQuery.matches

    let renderer: THREE.WebGLRenderer | null = null
    let waveGeom: THREE.BufferGeometry | null = null
    let waveMat: THREE.PointsMaterial | null = null
    let moteGeom: THREE.BufferGeometry | null = null
    let moteMat: THREE.PointsMaterial | null = null
    let starGeom: THREE.BufferGeometry | null = null
    let starMat: THREE.PointsMaterial | null = null
    let spriteTex: THREE.CanvasTexture | null = null
    let starTex: THREE.CanvasTexture | null = null
    let frameId = 0
    let disposed = false
    let pointerX = 0
    let pointerY = 0
    let smoothPointerX = 0
    let smoothPointerY = 0

    const isDark = theme === 'dark'

    try {
      const width = container.clientWidth || window.innerWidth
      const height = container.clientHeight || window.innerHeight

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(44, width / Math.max(1, height), 0.1, 100)
      camera.position.set(0, 4.1, 13.0)
      camera.lookAt(0, -0.2, 0)

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(width, height)
      renderer.domElement.style.display = 'block'
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      container.appendChild(renderer.domElement)

      spriteTex = createGlowSpriteTexture(isDark)

      // Layer 1: Luminous Wave Topology Field
      const cols = 64
      const rows = 38
      const total = cols * rows
      const positions = new Float32Array(total * 3)
      const baseCoords = new Float32Array(total * 2)
      const colors = new Float32Array(total * 3)

      const waveTrough = new THREE.Color(isDark ? '#475569' : '#94a3b8')
      const waveMid = new THREE.Color(isDark ? '#cbd5e1' : '#334155')
      const waveCrest = new THREE.Color(isDark ? '#ffffff' : '#0f172a')
      const tmpColor = new THREE.Color()

      let idx = 0
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = (c - cols / 2) * 0.42
          const z = (r - rows / 2) * 0.4
          positions[idx * 3] = x
          positions[idx * 3 + 1] = 0
          positions[idx * 3 + 2] = z

          baseCoords[idx * 2] = x
          baseCoords[idx * 2 + 1] = z
          colors[idx * 3] = waveMid.r
          colors[idx * 3 + 1] = waveMid.g
          colors[idx * 3 + 2] = waveMid.b
          idx += 1
        }
      }

      waveGeom = new THREE.BufferGeometry()
      waveGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      waveGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3))

      waveMat = new THREE.PointsMaterial({
        size: isDark ? (variant === 'login' ? 0.28 : 0.24) : 0.15,
        map: spriteTex ?? undefined,
        vertexColors: true,
        transparent: true,
        opacity: isDark ? (variant === 'login' ? 0.96 : 0.78) : variant === 'login' ? 0.44 : 0.3,
        depthWrite: false,
        blending: isDark ? THREE.AdditiveBlending : THREE.NormalBlending,
      })

      const wavePoints = new THREE.Points(waveGeom, waveMat)
      wavePoints.rotation.x = 0.06
      scene.add(wavePoints)

      // Layer 2: Floating Luminous Bokeh Motes (Larger glowing white halo orbs)
      const moteCount = isDark ? 210 : 80
      const motePositions = new Float32Array(moteCount * 3)
      const moteBase = new Float32Array(moteCount * 3)
      const moteBaseColors = new Float32Array(moteCount * 3)
      const moteColors = new Float32Array(moteCount * 3)

      const moteA = new THREE.Color(isDark ? '#f8fafc' : '#475569')
      const moteB = new THREE.Color(isDark ? '#ffffff' : '#0f766e')

      for (let m = 0; m < moteCount; m++) {
        const mx = (((m * 73) % 100) / 100 - 0.5) * 24
        const my = (((m * 41) % 100) / 100 - 0.25) * 9.5
        const mz = (((m * 97) % 100) / 100 - 0.5) * 14
        motePositions[m * 3] = mx
        motePositions[m * 3 + 1] = my
        motePositions[m * 3 + 2] = mz
        moteBase[m * 3] = mx
        moteBase[m * 3 + 1] = my
        moteBase[m * 3 + 2] = mz

        tmpColor.copy(moteA).lerp(moteB, (m % 5) / 4)
        moteBaseColors[m * 3] = tmpColor.r
        moteBaseColors[m * 3 + 1] = tmpColor.g
        moteBaseColors[m * 3 + 2] = tmpColor.b
        moteColors[m * 3] = tmpColor.r
        moteColors[m * 3 + 1] = tmpColor.g
        moteColors[m * 3 + 2] = tmpColor.b
      }

      moteGeom = new THREE.BufferGeometry()
      moteGeom.setAttribute('position', new THREE.BufferAttribute(motePositions, 3))
      moteGeom.setAttribute('color', new THREE.BufferAttribute(moteColors, 3))

      const baseMoteOpacity = isDark ? (variant === 'login' ? 0.96 : 0.72) : 0.25
      moteMat = new THREE.PointsMaterial({
        size: isDark ? (variant === 'login' ? 0.68 : 0.48) : 0.2,
        map: spriteTex ?? undefined,
        vertexColors: true,
        transparent: true,
        opacity: baseMoteOpacity,
        depthWrite: false,
        blending: isDark ? THREE.AdditiveBlending : THREE.NormalBlending,
      })

      const motePoints = new THREE.Points(moteGeom, moteMat)
      scene.add(motePoints)

      // Layer 3: Sharp Glowing White Starlight Sparkle Layer (dark mode)
      const starCount = isDark ? 68 : 0
      let starPoints: THREE.Points | null = null
      let starBase: Float32Array | null = null

      if (starCount > 0) {
        starTex = createStarSparkleTexture()
        const starPositions = new Float32Array(starCount * 3)
        starBase = new Float32Array(starCount * 3)
        const starColors = new Float32Array(starCount * 3)

        for (let s = 0; s < starCount; s++) {
          const sx = (((s * 89 + 17) % 100) / 100 - 0.5) * 26
          const sy = (((s * 53 + 29) % 100) / 100 - 0.2) * 10
          const sz = (((s * 67 + 11) % 100) / 100 - 0.5) * 12
          starPositions[s * 3] = sx
          starPositions[s * 3 + 1] = sy
          starPositions[s * 3 + 2] = sz
          starBase[s * 3] = sx
          starBase[s * 3 + 1] = sy
          starBase[s * 3 + 2] = sz

          starColors[s * 3] = 1
          starColors[s * 3 + 1] = 1
          starColors[s * 3 + 2] = 1
        }

        starGeom = new THREE.BufferGeometry()
        starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
        starGeom.setAttribute('color', new THREE.BufferAttribute(starColors, 3))

        starMat = new THREE.PointsMaterial({
          size: variant === 'login' ? 0.58 : 0.42,
          map: starTex ?? spriteTex ?? undefined,
          vertexColors: true,
          transparent: true,
          opacity: variant === 'login' ? 1 : 0.86,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })

        starPoints = new THREE.Points(starGeom, starMat)
        scene.add(starPoints)
      }

      const renderSceneFrame = (elapsed: number) => {
        if (!renderer || !waveGeom || !moteGeom || disposed) return
        const posAttr = waveGeom.getAttribute('position') as THREE.BufferAttribute
        const colAttr = waveGeom.getAttribute('color') as THREE.BufferAttribute
        const posArr = posAttr.array as Float32Array
        const colArr = colAttr.array as Float32Array

        smoothPointerX += (pointerX - smoothPointerX) * 0.04
        smoothPointerY += (pointerY - smoothPointerY) * 0.04

        for (let i = 0; i < total; i++) {
          const x = baseCoords[i * 2]
          const z = baseCoords[i * 2 + 1]
          const dist = Math.sqrt(x * x + z * z)
          const swell1 = Math.sin(x * 0.36 + elapsed * 0.82) * 0.52
          const swell2 = Math.cos(z * 0.34 - elapsed * 0.58) * 0.38
          const ripple = Math.sin(dist * 0.42 - elapsed * 1.02) * 0.22
          const y = swell1 + swell2 + ripple
          posArr[i * 3 + 1] = y

          const norm = Math.min(1, Math.max(0, (y + 1.02) / 2.04))
          if (norm < 0.5) {
            tmpColor.copy(waveTrough).lerp(waveMid, norm / 0.5)
          } else {
            tmpColor.copy(waveMid).lerp(waveCrest, (norm - 0.5) / 0.5)
          }
          colArr[i * 3] = tmpColor.r
          colArr[i * 3 + 1] = tmpColor.g
          colArr[i * 3 + 2] = tmpColor.b
        }

        posAttr.needsUpdate = true
        colAttr.needsUpdate = true

        const motePosAttr = moteGeom.getAttribute('position') as THREE.BufferAttribute
        const moteColAttr = moteGeom.getAttribute('color') as THREE.BufferAttribute
        const moteArr = motePosAttr.array as Float32Array
        const moteColArr = moteColAttr.array as Float32Array

        for (let m = 0; m < moteCount; m++) {
          const bx = moteBase[m * 3]
          const by = moteBase[m * 3 + 1]
          const bz = moteBase[m * 3 + 2]
          moteArr[m * 3] = bx + Math.sin(elapsed * 0.34 + m) * 0.45
          moteArr[m * 3 + 1] = by + Math.cos(elapsed * 0.44 + m * 0.7) * 0.55
          moteArr[m * 3 + 2] = bz

          if (isDark) {
            const twinkle = 0.52 + 0.48 * Math.sin(elapsed * 1.15 + m * 1.37)
            moteColArr[m * 3] = moteBaseColors[m * 3] * twinkle
            moteColArr[m * 3 + 1] = moteBaseColors[m * 3 + 1] * twinkle
            moteColArr[m * 3 + 2] = moteBaseColors[m * 3 + 2] * twinkle
          }
        }
        motePosAttr.needsUpdate = true
        if (isDark) {
          moteColAttr.needsUpdate = true
          if (moteMat) {
            moteMat.opacity = baseMoteOpacity * (0.92 + 0.08 * Math.sin(elapsed * 0.7))
          }
        }

        if (starGeom && starBase && starPoints) {
          const starPosAttr = starGeom.getAttribute('position') as THREE.BufferAttribute
          const starColAttr = starGeom.getAttribute('color') as THREE.BufferAttribute
          const starPosArr = starPosAttr.array as Float32Array
          const starColArr = starColAttr.array as Float32Array

          for (let s = 0; s < starCount; s++) {
            starPosArr[s * 3] = starBase[s * 3] + Math.sin(elapsed * 0.22 + s * 0.9) * 0.18
            starPosArr[s * 3 + 1] = starBase[s * 3 + 1] + Math.cos(elapsed * 0.28 + s * 1.1) * 0.22
            starPosArr[s * 3 + 2] = starBase[s * 3 + 2]

            const shimmer = 0.38 + 0.62 * (0.5 + 0.5 * Math.sin(elapsed * 1.85 + s * 2.13))
            starColArr[s * 3] = shimmer
            starColArr[s * 3 + 1] = shimmer
            starColArr[s * 3 + 2] = shimmer
          }
          starPosAttr.needsUpdate = true
          starColAttr.needsUpdate = true
          starPoints.rotation.y = smoothPointerX * 0.04
          starPoints.rotation.x = smoothPointerY * 0.025
        }

        wavePoints.rotation.y = Math.sin(elapsed * 0.14) * 0.1 + smoothPointerX * 0.08
        wavePoints.rotation.x = 0.06 + smoothPointerY * 0.04
        motePoints.rotation.y = smoothPointerX * 0.05
        renderer.render(scene, camera)
      }

      renderSceneFrame(0)

      const handlePointerMove = (e: MouseEvent) => {
        if (reducedMotion) return
        pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2
        pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2
      }
      window.addEventListener('mousemove', handlePointerMove, { passive: true })

      let startTime = performance.now()
      const animate = (now: number) => {
        if (disposed || reducedMotion) return
        const elapsed = (now - startTime) * 0.001
        renderSceneFrame(elapsed)
        frameId = window.requestAnimationFrame(animate)
      }

      if (!reducedMotion) {
        frameId = window.requestAnimationFrame(animate)
      }

      const handleMotionChange = (e: MediaQueryListEvent) => {
        reducedMotion = e.matches
        if (reducedMotion) {
          window.cancelAnimationFrame(frameId)
          renderSceneFrame(0)
        } else {
          startTime = performance.now()
          frameId = window.requestAnimationFrame(animate)
        }
      }
      motionQuery.addEventListener('change', handleMotionChange)

      const handleResize = () => {
        if (!container || !renderer || disposed) return
        const nextW = container.clientWidth || window.innerWidth
        const nextH = container.clientHeight || window.innerHeight
        camera.aspect = nextW / Math.max(1, nextH)
        camera.updateProjectionMatrix()
        renderer.setSize(nextW, nextH)
        if (reducedMotion) {
          renderSceneFrame(0)
        }
      }

      const resizeObserver = new ResizeObserver(handleResize)
      resizeObserver.observe(container)

      return () => {
        disposed = true
        window.cancelAnimationFrame(frameId)
        window.removeEventListener('mousemove', handlePointerMove)
        motionQuery.removeEventListener('change', handleMotionChange)
        resizeObserver.disconnect()
        waveGeom?.dispose()
        waveMat?.dispose()
        moteGeom?.dispose()
        moteMat?.dispose()
        starGeom?.dispose()
        starMat?.dispose()
        spriteTex?.dispose()
        starTex?.dispose()
        if (renderer) {
          renderer.dispose()
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement)
          }
        }
      }
    } catch {
      waveGeom?.dispose()
      waveMat?.dispose()
      moteGeom?.dispose()
      moteMat?.dispose()
      starGeom?.dispose()
      starMat?.dispose()
      spriteTex?.dispose()
      starTex?.dispose()
      renderer?.dispose()
      return undefined
    }
  }, [variant, theme])

  const fallbackGradient =
    theme === 'dark'
      ? variant === 'login'
        ? 'bg-[#000000] bg-[radial-gradient(ellipse_at_24%_20%,rgba(255,255,255,0.06),transparent_44%),radial-gradient(ellipse_at_78%_76%,rgba(226,232,240,0.04),transparent_52%)]'
        : 'bg-[#000000] bg-[radial-gradient(ellipse_at_18%_12%,rgba(255,255,255,0.045),transparent_42%),radial-gradient(ellipse_at_84%_84%,rgba(203,213,225,0.03),transparent_50%)]'
      : 'bg-[#eef6f5] bg-[radial-gradient(ellipse_at_20%_15%,rgba(255,255,255,0.9),transparent_50%),radial-gradient(ellipse_at_82%_80%,rgba(20,184,166,0.14),transparent_55%)]'

  const vignetteOverlay =
    theme === 'dark'
      ? 'bg-[radial-gradient(ellipse_at_center,transparent_58%,rgba(0,0,0,0.22)_82%,rgba(0,0,0,0.48)_100%)]'
      : 'bg-[radial-gradient(ellipse_at_center,transparent_48%,rgba(238,246,245,0.42)_84%,rgba(238,246,245,0.8)_100%)]'

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed inset-0 z-0 overflow-hidden transition-colors duration-300',
        fallbackGradient,
        className,
      )}
    >
      <div ref={containerRef} className="absolute inset-0" />
      <div className={cn('pointer-events-none absolute inset-0', vignetteOverlay)} />
    </div>
  )
}
