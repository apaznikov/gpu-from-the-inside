# GPU from the inside

An interactive course on how GPUs execute programs, for students who know C and want to understand why one
kernel is fast and another is slow: warps and divergence, coalescing, shared-memory banks, reduction, matrix
multiply, tensor cores and precision, fusion, profiling and the roofline, streams and overlap, attention tile by
tile, a compiler backend down to PTX and SASS, and data races. Thirteen chapters, exercises graded in the browser,
a glossary and an instructors' page.

**Read it at <https://apaznikov.github.io/gpu-from-the-inside/>**, or in Russian at
<https://apaznikov.github.io/gpu-from-the-inside/ru/> (English is the original).

Each chapter has three kinds of numbers, and the pages mark which is which:

- **recorded**: copied from a run of the CUDA programs in `programs/` on an NVIDIA GeForce RTX 2080 Ti, stored in
  `runs/` with checksums; never typed by hand;
- **model**: computed on the page by a formula or a simulator, to explain;
- **live**: measured in the reader's browser through WebGPU, on whatever GPU it finds.

## Layout

| Path | Contents |
|---|---|
| `programs/` | The CUDA programs behind the recorded numbers, one folder per chapter, a shared timing header, `Makefile` and `run.sh`. |
| `runs/2026-12-12/` | The recorded run the site shows: each program's output (`.tsv`), its standard error and exit status (`.err`), compiler output (PTX, SASS), the race detector's report, the GPU's `nvidia-smi -q`, `SHA256SUMS`, and a README on how it was made. |
| `site-src/` | The generator (`build.py`, `highlight.py`), page sources (`pages/en/`, `pages/ru/`), widgets (`js/`), the style (`css/site.css`), interface strings (`i18n/`), the chapter list, and `AUTHORING.md` on how a chapter is written. |
| `docs/` | The generated site, served by GitHub Pages: English in `docs/`, Russian in `docs/ru/`. |
| `audit/` | Reviews of the site before publication. |

## Use

Regenerate the site (Python 3, no dependencies):

```sh
python3 site-src/build.py
```

The build refuses to publish if a page is missing in one language, if a code or run file a page quotes does not
exist, or if the output contains a local path. The recorded tables reach the widgets through `docs/data.js`.

Serve it locally (fonts load only over http):

```sh
python3 -m http.server -d docs 8765
```

Rerun the programs (an NVIDIA GPU, CUDA 12; set `ARCH` for your GPU, e.g. `ARCH=sm_86`):

```sh
cd programs && make ARCH=sm_75 && RUN_DATE=$(date +%F) ./run.sh
```

A new run lands in `runs/<date>/`; the site always shows the latest run directory.
