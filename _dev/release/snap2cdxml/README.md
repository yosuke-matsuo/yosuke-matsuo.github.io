# Snap2CDXML

A browser tool that converts an image of one chemical structure into CDXML and MOL files that open in ChemDraw, following the layout of the drawing in the image.

- **Web version:** https://yosuke-matsuo.github.io/snap2cdxml/ (Japanese) and https://yosuke-matsuo.github.io/snap2cdxml/en/ (English)
- **Version:** {{VERSION}} ({{DATE}})

Everything runs in the browser, and the images are not sent anywhere.

## Features

- Pasting, dropping or opening an image of one structure
- Orientation and atom positions taken from the drawing, with wedged, hashed and wavy bonds and labels such as OMe, Boc and R<sup>1</sup>. Small tilts are straightened. When the drawing cannot be followed, the structure is drawn in a standard layout instead
- Correcting atoms and bonds on top of the original image
- Saving as CDXML (ACS Document 1996 settings), MOL and PNG, copying as CDXML, and showing the SMILES

Always compare the result with the original image. Structures can be misread, including their stereochemistry. Drawings with several structures, reaction schemes, and some notations are not supported.

## Methods

- Recognition: MolParser-Mobile-V2 (UniParser), converted to ONNX and run with ONNX Runtime Web. It gives the structure as text without atom positions
- Atom positions: lines and letters are traced in the image and matched to the recognized structure. For some drawings the structure is built from the traced lines and letters themselves
- Structure handling: RDKit.js

## Files

- `snap2cdxml/`: the tool as published on the web (`index.html` in Japanese, `en/index.html` in English)
- `snap2cdxml/assets/`: scripts, model weights and sample images
- `snap2cdxml/assets/licenses/`: licenses and notices of the bundled components

The tool is developed in a separate repository that holds test images from publications, so the tests are not included here.

## Running locally

Download the files and open `snap2cdxml/index.html` in a desktop version of Chrome or Edge, or serve the folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/snap2cdxml/.

## Citation

See `CITATION.cff`, or use "Cite this repository" on GitHub. Each release is archived on Zenodo with its own DOI.

## License

- Snap2CDXML code: MIT License (see `LICENSE`)
- MolParser-Mobile-V2 model weights (`snap2cdxml/assets/molparser-mobile-v2.js` and `molparser-mobile-v2-write.js`): [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), from [UniParser](https://huggingface.co/UniParser/MolParser-Mobile-V2), converted to FP32 and ONNX without retraining. **Non-commercial use only**; this applies to the tool as distributed with these weights
- RDKit.js, ONNX Runtime Web and other bundled components: see `snap2cdxml/assets/licenses/`

Snap2CDXML is an independent tool and is not affiliated with UniParser or the makers of ChemDraw.
