# Music Video Generator

Pipeline híbrido de criação de Music Videos (MVs / AMVs) dirigido por um único arquivo **`project.json`**. Combina palco 3D com avatar VRM em tempo real, tipografia cinética reativa à percussão, cenas narrativas em Motion Design, sincronização automática de letra/lip-sync, exportação `16:9` e `9:16` (TikTok / Shorts / Reels) e geração de legendas `.srt`.

> **Nota sobre o repositório:** Arquivos de áudio, modelos 3D, texturas, vídeos renderizados e dados específicos de música estão intencionalmente fora deste repositório via `.gitignore`.

---

## Módulos do Pipeline

- **Análise & Sincronização (`scripts/`):** `sync_audio.py`, `extract_beats.py`, `extract_audio_energy.py`, `prepare_remotion_data.py` — detectam BPM, batidas/drops (`beats.json`), energia espectral a 60fps (`audio_energy.json`), lip-sync de vogais (`lipsync.json`) e karaokê alinhado palavra por palavra (`karaoke.ass`) via `librosa` + `stable-ts`.
- **Coreografia Headless (`scripts/build_choreography.py`):** retargeting de animações `.fbx` (Mixamo) para avatares `.vrm` no Blender via NLA Editor, exportando `build/dance.vrma`.
- **Palco 3D (`renderer/`):** Three.js + `@pixiv/three-vrm` + `@pixiv/three-vrm-animation` + `EffectComposer` (Bloom), renderizado frame a frame via Playwright em `16:9` ou `9:16`.
- **Lyric Video Cinético (`lyric-video/`):** Canvas 2D determinístico a 60fps reativo a kicks, snares, toms, rolls e drops.
- **Motion Design & Créditos (`remotion-scenes/`):** cenas em React / TypeScript / Remotion alimentadas por `songData.json` e `project`.
- **Montagem & Legendas (`scripts/`):** `assemble_hybrid_mv.py` (`16:9` via FFmpeg `xfade`), `assemble_vertical_short.py` (`9:16` para TikTok/Shorts/Reels) e `export_subtitles.py` (`.srt` UTF-8).
- **Orquestrador (`scripts/run_pipeline.py`):** executa todas as etapas (ou etapas individuais) lendo `--project`.

---

## Requisitos e Instalação

- **Python 3.10+**: `librosa`, `numpy`, `scipy`, `torch`, `stable-ts`, `demucs`
- **Node.js 18+**
- **FFmpeg** disponível no `PATH`
- **Blender** com o add-on **VRM Format** instalado (para a etapa `choreography`)

Instale as dependências Node:

```powershell
# Renderer 3D (Three.js + Playwright)
cd renderer
npm install
cd ..

# Cenas Remotion
cd remotion-scenes
npm install
cd ..
```

---

## Como gerar um MV para sua música

1. **Crie o `project.json` a partir do template**:
   - Windows (PowerShell):
     ```powershell
     Copy-Item project.template.json project.json
     ```
   - Linux / macOS:
     ```bash
     cp project.template.json project.json
     ```

2. **Adicione seus assets em `assets/`** (ou aponte seus caminhos no `project.json`):
   - `audio.full`: música masterizada (`.wav`)
   - `audio.acapella`: faixa vocal isolada para alinhamento e lip-sync (`.wav`)
   - `audio.noVocals` *(opcional)*: instrumental para detecção mais limpa de percussão (se omitido/inexistente, usa `audio.full`)
   - `audio.lyrics`: letra marcada por seções (`[Verse 1]`, `[Pre-Chorus]`, `[Chorus]`, `[Bridge]`, `[Final Chorus]`)
   - `stage3d.vrm`: avatar `.vrm`
   - `stage3d.stageModel`, `stage3d.skyboxModel`, `stage3d.microphoneModel` (`.glb`, podem ser `null` para desativar)
   - `lyricVideo.starryBgImage`: imagem de fundo do Lyric Video (`.jpg`/`.png` ou `null`)

3. **Edite `project.json`**:
   - Preencha `title`, `subtitle`, `artist`, `producer`, `language`, `palette` e `credits`.
   - Ajuste `stage3d.choreography` com suas animações `.fbx` e o mapa por seção (`sectionMap` + `defaultClip`).
   - Se quiser corte vertical automático (`9:16`), habilite `shorts.enabled = true` e defina os trechos em `shorts.segments`.
   - Opcionalmente, informe `subtitles.translationsFile` com um JSON `{"pt-BR": [...], "en": [...]}` alinhado ao número de falas da letra.

4. **Execute o pipeline**:
   ```powershell
   # Simular todos os comandos sem renderizar
   python scripts/run_pipeline.py --project project.json --steps all --dry-run

   # Rodar etapas específicas ou todas em sequência
   python scripts/run_pipeline.py --project project.json --steps analyze
   python scripts/run_pipeline.py --project project.json --steps choreography
   python scripts/run_pipeline.py --project project.json --steps render
   python scripts/run_pipeline.py --project project.json --steps assemble
   python scripts/run_pipeline.py --project project.json --steps shorts
   python scripts/run_pipeline.py --project project.json --steps subtitles
   ```

---

## Estrutura do Projeto

- `project.template.json` — modelo completo de configuração para novos projetos
- `config/edit_plan.json` — plano de cortes e transições da montagem híbrida (`16:9`)
- `scripts/` — análise de áudio, coreografia Blender, montagem FFmpeg, legendas e orquestrador
- `renderer/` — palco 3D Three.js + controlador VRM + intro overlay
- `lyric-video/` — renderizador Canvas 2D de tipografia cinética
- `remotion-scenes/` — composições React / Remotion (`16:9` e bridge `9:16`)
