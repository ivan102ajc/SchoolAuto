# Локальная версия SchoolAuto для Windows

Для обычной работы [откройте сайт](https://schoolauto-omega.vercel.app/). Эта папка нужна только для разработки отдельного приложения с локальной базой SQLite. Данные не синхронизируются с веб-версией.

Команды из каталога `desktop`:

```sh
python -m pip install -r ../requirements-dev.txt
python app.py
```

Тесты: `python -m unittest -q` и `node --test extension/tests.mjs`. Для сборки под Windows используйте `python build.py` с установленными .NET Framework и Chrome. Расширение чтения расписания описано [отдельно](extension/README.md).
