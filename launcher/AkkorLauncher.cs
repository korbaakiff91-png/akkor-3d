using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace AkkorLauncher
{
    static class Program
    {
        private const string BaseUrl = "http://localhost:3001";
        private const string HealthUrl = "http://127.0.0.1:3001/api/health";

        [STAThread]
        static void Main(string[] args)
        {
            bool serverOnly = false;
            foreach (var arg in args)
            {
                if (string.Equals(arg, "--server-only", StringComparison.OrdinalIgnoreCase))
                {
                    serverOnly = true;
                }
            }

            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string serverScript = Path.Combine(appDir, "dist", "server", "index.js");
            string logPath = Path.Combine(appDir, "data", "launcher.log");

            try
            {
                if (!File.Exists(serverScript))
                {
                    if (!serverOnly)
                    {
                        MessageBox.Show(
                            "AKKOR 3D dosyaları bulunamadı.\n\nEğer uygulamayı doğrudan ZIP dosyasının içinden açtıysanız, lütfen önce ZIP dosyasına sağ tıklayıp \"Tümünü Ayıkla\" diyerek bir klasöre çıkarın ve klasör içindeki AKKOR-3D.exe dosyasını çalıştırın.",
                            "AKKOR 3D — Klasöre Çıkarın",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Information
                        );
                    }
                    return;
                }

                if (!IsServerHealthy())
                {
                    StartNodeServer(appDir, serverScript, logPath);
                    for (int i = 0; i < 48; i++)
                    {
                        Thread.Sleep(250);
                        if (IsServerHealthy()) break;
                    }
                }

                if (serverOnly)
                {
                    return;
                }

                if (!IsServerHealthy())
                {
                    MessageBox.Show(
                        "AKKOR 3D sunucusu başlatılamadı.\n\nAntivirüs yazılımınız engelliyor olabilir veya 3001 portu başka bir uygulama tarafından kullanılıyor olabilir.\nDetay için 'data\\launcher.log' dosyasına bakabilirsiniz.",
                        "AKKOR 3D — Başlatma Hatası",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Warning
                    );
                    return;
                }

                OpenAppWindow(BaseUrl);
            }
            catch (Exception ex)
            {
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(logPath));
                    File.AppendAllText(logPath, "[" + DateTime.Now.ToString("s") + "] " + ex + Environment.NewLine);
                }
                catch { }

                if (!serverOnly)
                {
                    MessageBox.Show(
                        "AKKOR 3D açılırken bir hata oluştu:\n" + ex.Message,
                        "AKKOR 3D",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
            }
        }

        private static bool IsServerHealthy()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(HealthUrl);
                req.Method = "GET";
                req.Timeout = 450;
                req.ReadWriteTimeout = 450;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    return resp.StatusCode == HttpStatusCode.OK;
                }
            }
            catch
            {
                return false;
            }
        }

        private static void StartNodeServer(string appDir, string serverScript, string logPath)
        {
            string bundledNode = Path.Combine(appDir, "runtime", "node.exe");
            string[] nodeCandidates = new[]
            {
                bundledNode,
                @"C:\Program Files\nodejs\node.exe",
                @"C:\Program Files (x86)\nodejs\node.exe",
                "node.exe"
            };

            string nodeExe = "node.exe";
            foreach (var c in nodeCandidates)
            {
                if (c == "node.exe" || File.Exists(c))
                {
                    nodeExe = c;
                    break;
                }
            }

            var psi = new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = "\"" + serverScript + "\"",
                WorkingDirectory = appDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };

            Process.Start(psi);

            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(logPath));
                File.AppendAllText(logPath, "[" + DateTime.Now.ToString("s") + "] Sunucu başlatıldı: " + nodeExe + Environment.NewLine);
            }
            catch { }
        }

        private static void OpenAppWindow(string url)
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string[] browserCandidates = new[]
            {
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                Path.Combine(localAppData, @"Google\Chrome\Application\chrome.exe"),
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
            };

            foreach (var browser in browserCandidates)
            {
                if (File.Exists(browser))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = browser,
                        Arguments = "--app=" + url,
                        UseShellExecute = false
                    });
                    return;
                }
            }

            // Fallback to default OS browser (Opera, Firefox, etc.)
            Process.Start(new ProcessStartInfo
            {
                FileName = url,
                UseShellExecute = true
            });
        }
    }
}
