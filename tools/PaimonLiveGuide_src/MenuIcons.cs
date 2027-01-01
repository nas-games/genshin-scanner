using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;

namespace PaimonLiveGuide
{
    internal enum MenuIconKind
    {
        WebApp,
        GuideBook,
        StartPlay,
        StopSquare,
        Restart,
        MapPin,
        LogsFolder,
        ExitDoor,
        InGameView,
        DocPage,
        TeamStar,
        Extension,
        SyncScan,
        UsersParty,
        ArtifactDiamond,
        WeaponSword,
        MaterialsCube,
        DevItemsFlask,
        CookingPot,
        AccountUser
    }

    internal sealed class MenuIcons : IDisposable
    {
        private readonly Dictionary<string, Bitmap> _cache = new Dictionary<string, Bitmap>();
        private readonly int _size;

        public MenuIcons(int size = 20)
        {
            _size = size;
        }

        public Bitmap Get(MenuIconKind kind, Color color)
        {
            string key = kind.ToString() + ":" + color.ToArgb();
            Bitmap cached;
            if (_cache.TryGetValue(key, out cached)) return cached;

            var bmp = RenderIcon(kind, color, _size);
            _cache[key] = bmp;
            return bmp;
        }

        public static Bitmap RenderIcon(MenuIconKind kind, Color color, int size)
        {
            var bmp = new Bitmap(size, size, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.Clear(Color.Transparent);

                // Normalize drawing to a 24x24 viewBox like Lucide/Feather icons.
                float s = size / 24f;
                g.ScaleTransform(s, s);

                float stroke = 1.8f;
                using (var pen = new Pen(color, stroke)
                {
                    StartCap = LineCap.Round,
                    EndCap = LineCap.Round,
                    LineJoin = LineJoin.Round
                })
                using (var brush = new SolidBrush(color))
                {
                    switch (kind)
                    {
                        case MenuIconKind.WebApp:
                            g.DrawEllipse(pen, 3f, 3f, 18f, 18f);
                            g.DrawLine(pen, 3.3f, 12f, 20.7f, 12f);
                            g.DrawEllipse(pen, 8.2f, 3f, 7.6f, 18f);
                            break;

                        case MenuIconKind.GuideBook:
                            // Open book
                            using (var left = new GraphicsPath())
                            {
                                left.AddLine(12f, 6.2f, 12f, 19.2f);
                                left.AddBezier(12f, 19.2f, 9f, 17.5f, 5.5f, 17.6f, 3f, 18.2f);
                                left.AddLine(3f, 18.2f, 3f, 5.6f);
                                left.AddBezier(3f, 5.6f, 6f, 4.8f, 9.2f, 4.9f, 12f, 6.2f);
                                g.DrawPath(pen, left);
                            }
                            using (var right = new GraphicsPath())
                            {
                                right.AddLine(12f, 6.2f, 12f, 19.2f);
                                right.AddBezier(12f, 19.2f, 15f, 17.5f, 18.5f, 17.6f, 21f, 18.2f);
                                right.AddLine(21f, 18.2f, 21f, 5.6f);
                                right.AddBezier(21f, 5.6f, 18f, 4.8f, 14.8f, 4.9f, 12f, 6.2f);
                                g.DrawPath(pen, right);
                            }
                            break;

                        case MenuIconKind.StartPlay:
                            g.DrawEllipse(pen, 3f, 3f, 18f, 18f);
                            var tri = new[]
                            {
                                new PointF(10f, 8.3f),
                                new PointF(16.2f, 12f),
                                new PointF(10f, 15.7f)
                            };
                            g.DrawPolygon(pen, tri);
                            break;

                        case MenuIconKind.StopSquare:
                            g.DrawEllipse(pen, 3f, 3f, 18f, 18f);
                            using (var sq = RoundRect(new RectangleF(8.7f, 8.7f, 6.6f, 6.6f), 1.3f))
                            {
                                g.DrawPath(pen, sq);
                            }
                            break;

                        case MenuIconKind.Restart:
                            g.DrawArc(pen, 4f, 4f, 16f, 16f, -55f, 295f);
                            // Arrowhead at top-right
                            g.DrawLine(pen, 15.6f, 3.8f, 16.9f, 8.1f);
                            g.DrawLine(pen, 16.9f, 8.1f, 12.6f, 8.3f);
                            break;

                        case MenuIconKind.MapPin:
                            using (var pin = new GraphicsPath())
                            {
                                pin.AddArc(5.5f, 3f, 13f, 13f, 180f, 180f);
                                pin.AddBezier(18.5f, 10f, 18.5f, 14.8f, 12f, 21f, 12f, 21f);
                                pin.AddBezier(12f, 21f, 5.5f, 14.8f, 5.5f, 10f, 5.5f, 9.5f);
                                g.DrawPath(pen, pin);
                            }
                            g.DrawEllipse(pen, 9.4f, 7f, 5.2f, 5.2f);
                            break;

                        case MenuIconKind.LogsFolder:
                            using (var folder = new GraphicsPath())
                            {
                                folder.AddLine(4f, 19f, 20f, 19f);
                                folder.AddArc(18.2f, 16.4f, 2.8f, 2.6f, 90f, -90f);
                                folder.AddLine(21f, 17.5f, 21f, 9.5f);
                                folder.AddArc(18.2f, 7.6f, 2.8f, 2.8f, 0f, -90f);
                                folder.AddLine(19.6f, 7.6f, 11.4f, 7.6f);
                                folder.AddLine(11.4f, 7.6f, 9.4f, 5f);
                                folder.AddLine(9.4f, 5f, 4.6f, 5f);
                                folder.AddArc(3f, 5f, 3.2f, 3.2f, 270f, -90f);
                                folder.AddLine(3f, 6.6f, 3f, 17.6f);
                                folder.AddArc(3f, 16.4f, 2.8f, 2.6f, 180f, -90f);
                                g.DrawPath(pen, folder);
                            }
                            break;

                        case MenuIconKind.ExitDoor:
                            // Rounded door frame with right exit arrow (matches Windows 11 style).
                            using (var door = new GraphicsPath())
                            {
                                door.AddArc(3.5f, 4f, 4f, 4f, 180f, 90f);
                                door.AddLine(5.5f, 4f, 12f, 4f);
                                door.AddArc(10.5f, 4f, 3.5f, 3.5f, 270f, 90f);
                                door.AddLine(14f, 5.8f, 14f, 8f);
                                g.DrawPath(pen, door);
                            }
                            using (var doorB = new GraphicsPath())
                            {
                                doorB.AddLine(14f, 16f, 14f, 18.2f);
                                doorB.AddArc(10.5f, 16.5f, 3.5f, 3.5f, 0f, 90f);
                                doorB.AddLine(12f, 20f, 5.5f, 20f);
                                doorB.AddArc(3.5f, 16f, 4f, 4f, 90f, 90f);
                                g.DrawPath(pen, doorB);
                            }
                            g.DrawLine(pen, 3.5f, 6f, 3.5f, 18f);
                            g.DrawLine(pen, 9.5f, 12f, 20.5f, 12f);
                            g.DrawLine(pen, 16.8f, 8.5f, 20.5f, 12f);
                            g.DrawLine(pen, 16.8f, 15.5f, 20.5f, 12f);
                            break;

                        case MenuIconKind.InGameView:
                            // Four-point star diamond
                            var star = new[]
                            {
                                new PointF(12f, 3f),
                                new PointF(14.5f, 9.5f),
                                new PointF(21f, 12f),
                                new PointF(14.5f, 14.5f),
                                new PointF(12f, 21f),
                                new PointF(9.5f, 14.5f),
                                new PointF(3f, 12f),
                                new PointF(9.5f, 9.5f)
                            };
                            g.DrawPolygon(pen, star);
                            break;

                        case MenuIconKind.DocPage:
                            using (var doc = RoundRect(new RectangleF(5f, 3.2f, 14f, 17.6f), 2.2f))
                            {
                                g.DrawPath(pen, doc);
                            }
                            g.DrawLine(pen, 8.5f, 8.5f, 15.5f, 8.5f);
                            g.DrawLine(pen, 8.5f, 12.2f, 15.5f, 12.2f);
                            g.DrawLine(pen, 8.5f, 15.9f, 12.8f, 15.9f);
                            break;

                        case MenuIconKind.TeamStar:
                            using (var sq1 = RoundRect(new RectangleF(3.5f, 3.5f, 7f, 7f), 1.4f)) g.DrawPath(pen, sq1);
                            using (var sq2 = RoundRect(new RectangleF(13.5f, 3.5f, 7f, 7f), 1.4f)) g.DrawPath(pen, sq2);
                            using (var sq3 = RoundRect(new RectangleF(3.5f, 13.5f, 7f, 7f), 1.4f)) g.DrawPath(pen, sq3);
                            using (var sq4 = RoundRect(new RectangleF(13.5f, 13.5f, 7f, 7f), 1.4f)) g.DrawPath(pen, sq4);
                            break;

                        case MenuIconKind.Extension:
                            // Clean puzzle-piece outline representing browser extension.
                            using (var pz = new GraphicsPath())
                            {
                                pz.AddLine(4f, 9f, 8.2f, 9f);
                                pz.AddArc(8.2f, 4f, 5f, 5f, 180f, 180f);
                                pz.AddLine(13.2f, 9f, 16.2f, 9f);
                                pz.AddLine(16.2f, 9f, 16.2f, 12.2f);
                                pz.AddArc(16.2f, 12.2f, 4.6f, 4.6f, 270f, 180f);
                                pz.AddLine(16.2f, 16.8f, 16.2f, 20f);
                                pz.AddLine(16.2f, 20f, 4f, 20f);
                                pz.AddLine(4f, 20f, 4f, 9f);
                                g.DrawPath(pen, pz);
                            }
                            break;

                        case MenuIconKind.SyncScan:
                            // Scan viewfinder brackets with horizontal line.
                            g.DrawLines(pen, new[] { new PointF(3.5f, 8f), new PointF(3.5f, 4.5f), new PointF(7f, 4.5f) });
                            g.DrawLines(pen, new[] { new PointF(17f, 4.5f), new PointF(20.5f, 4.5f), new PointF(20.5f, 8f) });
                            g.DrawLines(pen, new[] { new PointF(3.5f, 16f), new PointF(3.5f, 19.5f), new PointF(7f, 19.5f) });
                            g.DrawLines(pen, new[] { new PointF(17f, 19.5f), new PointF(20.5f, 19.5f), new PointF(20.5f, 16f) });
                            g.DrawLine(pen, 5.5f, 12f, 18.5f, 12f);
                            break;

                        case MenuIconKind.UsersParty:
                            g.DrawEllipse(pen, 6f, 4.5f, 6f, 6f);
                            g.DrawArc(pen, 3f, 13f, 12f, 10f, 180f, 180f);
                            g.DrawArc(pen, 13.2f, 5.5f, 5f, 5f, -90f, 180f);
                            g.DrawArc(pen, 13.5f, 13.5f, 7.5f, 8f, -90f, 90f);
                            break;

                        case MenuIconKind.ArtifactDiamond:
                            g.DrawPolygon(pen, new[]
                            {
                                new PointF(12f, 3f),
                                new PointF(20f, 10f),
                                new PointF(12f, 21f),
                                new PointF(4f, 10f)
                            });
                            g.DrawLine(pen, 4f, 10f, 20f, 10f);
                            g.DrawLine(pen, 12f, 3f, 9.2f, 10f);
                            g.DrawLine(pen, 12f, 3f, 14.8f, 10f);
                            break;

                        case MenuIconKind.WeaponSword:
                            g.DrawLine(pen, 14.5f, 4f, 20f, 4f);
                            g.DrawLine(pen, 20f, 4f, 20f, 9.5f);
                            g.DrawLine(pen, 20f, 4f, 8.5f, 15.5f);
                            g.DrawLine(pen, 6.2f, 13.2f, 10.8f, 17.8f);
                            g.DrawLine(pen, 8.5f, 15.5f, 4.5f, 19.5f);
                            g.DrawLine(pen, 3.8f, 18.8f, 5.2f, 20.2f);
                            break;

                        case MenuIconKind.MaterialsCube:
                            g.DrawPolygon(pen, new[]
                            {
                                new PointF(12f, 3.2f),
                                new PointF(19.8f, 7.6f),
                                new PointF(19.8f, 16.4f),
                                new PointF(12f, 20.8f),
                                new PointF(4.2f, 16.4f),
                                new PointF(4.2f, 7.6f)
                            });
                            g.DrawLine(pen, 4.2f, 7.6f, 12f, 12f);
                            g.DrawLine(pen, 19.8f, 7.6f, 12f, 12f);
                            g.DrawLine(pen, 12f, 12f, 12f, 20.8f);
                            break;

                        case MenuIconKind.DevItemsFlask:
                            g.DrawLine(pen, 9f, 4f, 15f, 4f);
                            g.DrawLine(pen, 10.2f, 4f, 10.2f, 9.2f);
                            g.DrawLine(pen, 13.8f, 4f, 13.8f, 9.2f);
                            using (var flask = new GraphicsPath())
                            {
                                flask.AddLine(10.2f, 9.2f, 5.2f, 18.2f);
                                flask.AddArc(4.8f, 16.6f, 3.6f, 3.4f, 145f, -55f);
                                flask.AddLine(6.6f, 20f, 17.4f, 20f);
                                flask.AddArc(15.6f, 16.6f, 3.6f, 3.4f, 90f, -55f);
                                flask.AddLine(18.8f, 18.2f, 13.8f, 9.2f);
                                g.DrawPath(pen, flask);
                            }
                            g.DrawLine(pen, 7.8f, 15f, 16.2f, 15f);
                            break;

                        case MenuIconKind.CookingPot:
                            // Pot body + lid + handles
                            g.DrawLine(pen, 6f, 8.5f, 18f, 8.5f);
                            g.DrawArc(pen, 9.5f, 5.2f, 5f, 4.5f, 180f, 180f);
                            g.DrawLine(pen, 3.8f, 11.2f, 6f, 11.2f);
                            g.DrawLine(pen, 18f, 11.2f, 20.2f, 11.2f);
                            using (var pot = new GraphicsPath())
                            {
                                pot.AddLine(6f, 10.5f, 6f, 16.5f);
                                pot.AddArc(6f, 14.5f, 5.5f, 5f, 180f, -90f);
                                pot.AddLine(8.8f, 19.5f, 15.2f, 19.5f);
                                pot.AddArc(12.5f, 14.5f, 5.5f, 5f, 90f, -90f);
                                pot.AddLine(18f, 16.5f, 18f, 10.5f);
                                g.DrawPath(pen, pot);
                            }
                            break;

                        case MenuIconKind.AccountUser:
                            g.DrawEllipse(pen, 8f, 4.5f, 8f, 8f);
                            g.DrawArc(pen, 4.5f, 14f, 15f, 10f, 180f, 180f);
                            break;
                    }
                }
            }
            return bmp;
        }

        private static GraphicsPath RoundRect(RectangleF r, float radius)
        {
            float d = radius * 2f;
            var path = new GraphicsPath();
            path.AddArc(r.Left, r.Top, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Top, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        public void Dispose()
        {
            foreach (var kv in _cache)
            {
                if (kv.Value != null) kv.Value.Dispose();
            }
            _cache.Clear();
        }
    }
}
