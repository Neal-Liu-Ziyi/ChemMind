# Python environment

- Use the existing shared Python 3.11 environment `autoresearch` for this project's Python development, document parsing, OCR and parser evaluation. Set `AUTO_R_PYTHON_EXECUTABLE` to its Python executable.
- Do not create additional Conda environments or virtual environments for individual tools. Do not install this project's parser dependencies into personal environments such as `agent_dev`.
- Check the shared environment's Python/dependency compatibility before installation. A Python upgrade must preserve and revalidate the existing OCR and Worker behavior; renaming the environment does not imply that a version upgrade has been completed.
- Keep model files and generated evaluation artifacts separate from the Python environment. See `docs/python-runtime.md` for the current paths and compatibility boundary.
