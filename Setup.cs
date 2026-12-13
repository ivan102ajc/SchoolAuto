using System;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

class Setup {
    [STAThread]
    static int Main(string[] args) {
        bool test = args.Length == 2 && args[0] == "--test";
        string dir = test ? args[1] : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "SchoolAuto");
        string app = Path.Combine(dir, "SchoolAuto.exe");
        if (test && Directory.Exists(dir)) return 2;
        if (!test && MessageBox.Show("Установить SchoolAuto и создать ярлык в меню «Пуск»?\n\n" + dir + "\nЗакройте предыдущую версию перед обновлением.", "SchoolAuto", MessageBoxButtons.YesNo) != DialogResult.Yes) return 0;
        try {
            Directory.CreateDirectory(dir);
            string tmp = Path.Combine(dir, Guid.NewGuid().ToString() + ".tmp");
            using (Stream input = Assembly.GetExecutingAssembly().GetManifestResourceStream("SchoolAuto.exe"))
            using (FileStream output = new FileStream(tmp, FileMode.CreateNew)) input.CopyTo(output);
            if (File.Exists(app)) File.Replace(tmp, app, null);
            else File.Move(tmp, app);
            if (!test) {
                dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                dynamic shortcut = shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "SchoolAuto.lnk"));
                shortcut.TargetPath = app;
                shortcut.WorkingDirectory = dir;
                shortcut.Save();
                MessageBox.Show("Готово. Запустите SchoolAuto через меню «Пуск».", "SchoolAuto");
            }
            return 0;
        } catch (Exception e) {
            if (!test) MessageBox.Show(e.Message, "SchoolAuto: ошибка установки");
            return 1;
        }
    }
}
