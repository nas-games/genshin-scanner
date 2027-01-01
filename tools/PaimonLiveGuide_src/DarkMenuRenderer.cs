using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace PaimonLiveGuide
{
    internal sealed class DarkColorTable : ProfessionalColorTable
    {
        public static readonly Color Bg = Color.FromArgb(14, 23, 39);
        public static readonly Color BgHover = Color.FromArgb(29, 46, 74);
        public static readonly Color BorderSolid = Color.FromArgb(56, 70, 92);
        public static readonly Color SepColor = Color.FromArgb(40, 54, 76);
        public static readonly Color TextPrimary = Color.FromArgb(228, 234, 242);
        public static readonly Color TextMuted = Color.FromArgb(142, 158, 182);
        public static readonly Color IconColor = Color.FromArgb(182, 196, 216);
        public static readonly Color Gold = Color.FromArgb(230, 190, 106);

        public override Color ToolStripDropDownBackground { get { return Bg; } }
        public override Color MenuBorder { get { return BorderSolid; } }
        public override Color MenuItemBorder { get { return Color.Transparent; } }
        public override Color MenuItemSelected { get { return BgHover; } }
        public override Color ImageMarginGradientBegin { get { return Bg; } }
        public override Color ImageMarginGradientMiddle { get { return Bg; } }
        public override Color ImageMarginGradientEnd { get { return Bg; } }
        public override Color SeparatorDark { get { return SepColor; } }
        public override Color SeparatorLight { get { return Color.Transparent; } }
    }

    internal static class Win11Dwm
    {
        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        private const int DWMWCP_ROUND = 2;

        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        public static void TryApplyRoundedCorners(Control control)
        {
            if (control == null || !control.IsHandleCreated) return;
            try
            {
                int pref = DWMWCP_ROUND;
                DwmSetWindowAttribute(control.Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
            }
            catch
            {
                // Older Windows versions ignore DWM rounded corners safely.
            }
        }
    }

    internal sealed class DarkMenuRenderer : ToolStripProfessionalRenderer
    {
        private readonly float _scale;

        public DarkMenuRenderer(float scale = 1.0f) : base(new DarkColorTable())
        {
            _scale = Math.Max(1.0f, scale);
            RoundedEdges = false;
        }

        private int S(float px)
        {
            return (int)Math.Round(px * _scale);
        }

        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            using (var brush = new SolidBrush(DarkColorTable.Bg))
            {
                e.Graphics.FillRectangle(brush, e.AffectedBounds);
            }
        }

        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            var rect = new Rectangle(0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1);
            using (var pen = new Pen(DarkColorTable.BorderSolid, 1f))
            {
                e.Graphics.DrawRectangle(pen, rect);
            }
        }

        protected override void OnRenderImageMargin(ToolStripRenderEventArgs e)
        {
            using (var brush = new SolidBrush(DarkColorTable.Bg))
            {
                e.Graphics.FillRectangle(brush, e.AffectedBounds);
            }
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            var item = e.Item;
            if (item.Tag is string && (string)item.Tag == "welcome_header") return;

            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;

            if (item.Enabled && item.Selected)
            {
                int mx = S(6);
                int my = S(2);
                var rect = new Rectangle(mx, my, item.Width - mx * 2, item.Height - my * 2);
                using (var path = CreateRoundRect(rect, S(6)))
                using (var brush = new SolidBrush(DarkColorTable.BgHover))
                {
                    g.FillPath(brush, path);
                }
            }

            // Draw item.Image directly here because WinForms skips OnRenderItemImage when ShowImageMargin=false.
            if (item.Image != null)
            {
                int size = item.Image.Height;
                int x = S(18);
                int y = (item.Height - size) / 2;
                g.DrawImage(item.Image, new Rectangle(x, y, size, size));
            }
        }

        protected override void OnRenderItemImage(ToolStripItemImageRenderEventArgs e)
        {
            // Intentionally handled in OnRenderMenuItemBackground to avoid double-drawing and ShowImageMargin bugs.
        }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            Color color;
            if (!e.Item.Enabled)
            {
                color = DarkColorTable.TextMuted;
            }
            else if (e.Item.Selected)
            {
                color = Color.White;
            }
            else
            {
                color = DarkColorTable.TextPrimary;
            }

            int textX = S(52);
            int rightPad = S(28);
            var textRect = new Rectangle(textX, 0, Math.Max(10, e.Item.Width - textX - rightPad), e.Item.Height);
            TextRenderer.DrawText(
                e.Graphics,
                e.Text,
                e.TextFont,
                textRect,
                color,
                TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
        }

        protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e)
        {
            e.ArrowColor = e.Item.Enabled && e.Item.Selected
                ? DarkColorTable.Gold
                : DarkColorTable.TextMuted;
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            float cx = e.Item.Width - S(18);
            float cy = e.Item.Height / 2f;
            float aw = 3.2f * _scale;
            float ah = 5.0f * _scale;
            using (var pen = new Pen(e.ArrowColor, Math.Max(1.5f, 1.4f * _scale))
            {
                StartCap = LineCap.Round,
                EndCap = LineCap.Round,
                LineJoin = LineJoin.Round
            })
            {
                g.DrawLine(pen, cx - aw, cy - ah, cx + aw * 0.6f, cy);
                g.DrawLine(pen, cx + aw * 0.6f, cy, cx - aw, cy + ah);
            }
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            int y = e.Item.Height / 2;
            int pad = S(16);
            using (var pen = new Pen(DarkColorTable.SepColor, 1f))
            {
                e.Graphics.DrawLine(pen, pad, y, e.Item.Width - pad, y);
            }
        }

        private static GraphicsPath CreateRoundRect(Rectangle r, int radius)
        {
            int d = radius * 2;
            var path = new GraphicsPath();
            path.AddArc(r.Left, r.Top, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Top, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    internal sealed class PaimonHeaderControl : Control
    {
        private Bitmap _avatar;
        private string _greeting = "Paimon Live Guide";
        private string _statusText = "Checking…";
        private Color _dotColor = Color.FromArgb(148, 163, 184);
        private Font _titleFont;
        private Font _subFont;
        private readonly float _scale;

        public PaimonHeaderControl(Bitmap paimonSource, int width, int height, float scale = 1.0f)
        {
            _scale = Math.Max(1.0f, scale);
            SetStyle(
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.UserPaint |
                ControlStyles.SupportsTransparentBackColor,
                true);

            BackColor = DarkColorTable.Bg;
            Size = new Size(width, height);
            Margin = new Padding(0);
            _titleFont = new Font("Segoe UI", 10.5f, FontStyle.Bold);
            _subFont = new Font("Segoe UI", 8.75f, FontStyle.Regular);

            if (paimonSource != null)
            {
                _avatar = RenderCircularAvatar(paimonSource, height - S(20));
            }
        }

        private int S(float px)
        {
            return (int)Math.Round(px * _scale);
        }

        public void UpdateStatus(string greeting, string statusText, Color dotColor)
        {
            _greeting = greeting;
            _statusText = statusText;
            _dotColor = dotColor;
            Invalidate();
        }

        public Bitmap RenderToBitmap()
        {
            var bmp = new Bitmap(Width, Height, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            DrawToGraphics(Graphics.FromImage(bmp), true);
            return bmp;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            DrawToGraphics(e.Graphics, false);
        }

        internal void DrawToGraphics(Graphics g, bool disposeGraphics)
        {
            try
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.CompositingQuality = CompositingQuality.HighQuality;

                // Subtle deep celestial header backdrop gradient.
                var rect = new Rectangle(0, 0, Width, Height);
                using (var bg = new LinearGradientBrush(
                    rect,
                    Color.FromArgb(20, 36, 62),
                    Color.FromArgb(14, 23, 39),
                    LinearGradientMode.Vertical))
                {
                    g.FillRectangle(bg, rect);
                }

                // Soft teal ambient glow behind Paimon avatar.
                int avSize = Height - S(20);
                int avX = S(16);
                int avY = (Height - avSize) / 2;
                int glowPad = S(8);
                using (var gp = new GraphicsPath())
                {
                    gp.AddEllipse(avX - glowPad, avY - glowPad, avSize + glowPad * 2, avSize + glowPad * 2);
                    using (var pgb = new PathGradientBrush(gp))
                    {
                        pgb.CenterColor = Color.FromArgb(72, 0, 210, 198);
                        pgb.SurroundColors = new[] { Color.FromArgb(0, 0, 210, 198) };
                        g.FillEllipse(pgb, avX - glowPad, avY - glowPad, avSize + glowPad * 2, avSize + glowPad * 2);
                    }
                }

                if (_avatar != null)
                {
                    g.DrawImage(_avatar, new Rectangle(avX, avY, avSize, avSize));
                }

                int textX = avX + avSize + S(14);
                int textW = Math.Max(40, Width - textX - S(16));

                // Measure real rendered line heights so title, status dot, and subtitle align at ANY DPI.
                Size titleSz = TextRenderer.MeasureText(g, _greeting, _titleFont, new Size(textW, 200), TextFormatFlags.NoPrefix);
                Size subSz = TextRenderer.MeasureText(g, _statusText, _subFont, new Size(textW, 200), TextFormatFlags.NoPrefix);
                int gap = S(3);
                int blockH = titleSz.Height + gap + subSz.Height;
                int blockY = (Height - blockH) / 2;

                var titleRect = new Rectangle(textX, blockY, textW, titleSz.Height);
                TextRenderer.DrawText(
                    g,
                    _greeting,
                    _titleFont,
                    titleRect,
                    DarkColorTable.Gold,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);

                int subY = blockY + titleSz.Height + gap;
                int dotSize = S(8);
                int dotY = subY + (subSz.Height - dotSize) / 2 + 1;
                using (var dotBrush = new SolidBrush(_dotColor))
                {
                    g.FillEllipse(dotBrush, textX, dotY, dotSize, dotSize);
                }

                int subTextX = textX + dotSize + S(7);
                var subRect = new Rectangle(subTextX, subY, Math.Max(20, Width - subTextX - S(16)), subSz.Height);
                TextRenderer.DrawText(
                    g,
                    _statusText,
                    _subFont,
                    subRect,
                    Color.FromArgb(196, 208, 224),
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
            }
            finally
            {
                if (disposeGraphics) g.Dispose();
            }
        }

        private static Bitmap RenderCircularAvatar(Bitmap src, int size)
        {
            var bmp = new Bitmap(size, size, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                // Slightly zoomed circular portrait framed on Paimon's welcoming face & halo.
                var inner = new RectangleF(1.5f, 1.5f, size - 3f, size - 3f);
                using (var clip = new GraphicsPath())
                {
                    clip.AddEllipse(inner);
                    g.SetClip(clip);
                    // Crop slightly tighter around Paimon's face/halo from the 512x512 badge.
                    int marginX = (int)(src.Width * 0.08f);
                    int marginTop = (int)(src.Height * 0.04f);
                    int cropW = src.Width - marginX * 2;
                    int cropH = cropW;
                    g.DrawImage(src, inner, new Rectangle(marginX, marginTop, cropW, cropH), GraphicsUnit.Pixel);
                    g.ResetClip();
                }

                using (var ringPen = new Pen(DarkColorTable.Gold, 1.6f))
                {
                    g.DrawEllipse(ringPen, inner);
                }
            }
            return bmp;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_avatar != null) { _avatar.Dispose(); _avatar = null; }
                if (_titleFont != null) { _titleFont.Dispose(); _titleFont = null; }
                if (_subFont != null) { _subFont.Dispose(); _subFont = null; }
            }
            base.Dispose(disposing);
        }
    }
}
