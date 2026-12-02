package com.venomhomesolutions.tracker;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

final class QuotePdf {
    private static final int PAGE_WIDTH = 612;
    private static final int PAGE_HEIGHT = 792;
    private static final int MARGIN = 46;
    private static final int RIGHT = PAGE_WIDTH - MARGIN;
    private static final int CONTENT_WIDTH = RIGHT - MARGIN;
    private static final int CONTENT_BOTTOM = 720;
    private static final int ITEM_WIDTH = 253;
    private static final int QUANTITY_COLUMN = 359;
    private static final int PRICE_COLUMN = 464;
    private static final int TABLE_HEADER_HEIGHT = 28;
    private static final int INK = Color.rgb(17, 17, 17);
    private static final int MUTED = Color.rgb(78, 78, 78);
    private static final int RULE = Color.rgb(214, 214, 214);

    private QuotePdf() {}

    static void write(AssetManager assets, JSONObject quote, OutputStream output) throws Exception {
        JSONArray items = quote.getJSONArray("items");
        String number = quote.getString("number");
        String terms = quote.getString("terms");
        StaticLayout termsLayout = layout(terms, CONTENT_WIDTH, 10, false, MUTED);
        int closingHeight = 41 + (terms.isEmpty() ? 0 : 25 + termsLayout.getHeight());

        PdfDocument document = new PdfDocument();
        PdfDocument.Page page = null;
        try {
            int pageNumber = 1;
            page = startPage(document, pageNumber);
            Canvas canvas = page.getCanvas();
            int y = firstPageHeader(assets, canvas, quote, number);
            boolean tableStarted = false;
            for (int index = 0; index < items.length(); index++) {
                JSONObject item = items.getJSONObject(index);
                StaticLayout description = layout(item.getString("description"), ITEM_WIDTH, 11, false, INK);
                int rowHeight = Math.max(31, description.getHeight() + 18);
                boolean lastItem = index == items.length() - 1;
                int needed = rowHeight + (tableStarted ? 0 : TABLE_HEADER_HEIGHT) + (lastItem ? closingHeight : 0);
                if (y + needed > CONTENT_BOTTOM) {
                    footer(canvas, number, pageNumber);
                    document.finishPage(page);
                    page = null;
                    page = startPage(document, ++pageNumber);
                    canvas = page.getCanvas();
                    y = continuationHeader(canvas, number);
                    tableStarted = false;
                }
                if (!tableStarted) {
                    tableHeader(canvas, y);
                    y += TABLE_HEADER_HEIGHT;
                    tableStarted = true;
                }
                drawItem(canvas, item, description, y, rowHeight);
                y += rowHeight;
            }
            int closingTop = pageNumber == 1 ? Math.max(y, Math.min(626, CONTENT_BOTTOM - closingHeight)) : y;
            drawTotal(canvas, quote.getString("total"), closingTop);
            if (!terms.isEmpty()) {
                text(canvas, "TERMS OR EXCLUSIONS", MARGIN, closingTop + 54, 9, true, MUTED);
                drawBlock(canvas, termsLayout, MARGIN, closingTop + 61);
            }
            footer(canvas, number, pageNumber);
            document.finishPage(page);
            page = null;
            document.writeTo(output);
        } finally {
            if (page != null) document.finishPage(page);
            document.close();
        }
    }

    private static PdfDocument.Page startPage(PdfDocument document, int pageNumber) {
        return document.startPage(new PdfDocument.PageInfo.Builder(PAGE_WIDTH, PAGE_HEIGHT, pageNumber).create());
    }

    private static int firstPageHeader(AssetManager assets, Canvas canvas, JSONObject quote, String number) throws Exception {
        try (InputStream input = assets.open("logo.png")) {
            Bitmap logo = BitmapFactory.decodeStream(input);
            if (logo != null) canvas.drawBitmap(logo, null, new Rect(MARGIN, 43, MARGIN + 51, 94), null);
        }
        text(canvas, "VENOM HOME SOLUTIONS", MARGIN + 62, 58, 15, true, INK);
        text(canvas, "Joshua Avenaim  |  312-532-9283", MARGIN + 62, 78, 11, false, MUTED);
        text(canvas, "venomhomesolutions.in@gmail.com", MARGIN + 62, 95, 11, false, MUTED);
        line(canvas, 116, INK);
        text(canvas, "QUOTE", MARGIN, 167, 40, true, INK);
        text(canvas, number, MARGIN, 189, 11, true, MUTED);
        text(canvas, "QUOTE DATE", 324, 149, 9, true, MUTED);
        text(canvas, quote.getString("issued"), 324, 170, 11, false, INK);
        String expires = quote.getString("expires");
        if (!expires.isEmpty()) {
            text(canvas, "VALID UNTIL", 454, 149, 9, true, MUTED);
            text(canvas, expires, 454, 170, 11, false, INK);
        }
        line(canvas, 208, RULE);

        int y = 231;
        String client = quote.getString("client");
        String address = quote.getString("address");
        if (!client.isEmpty() || !address.isEmpty()) {
            text(canvas, "PREPARED FOR", MARGIN, y, 9, true, MUTED);
            y += 7;
            if (!client.isEmpty()) y += drawBlock(canvas, layout(client, CONTENT_WIDTH, 11, true, INK), MARGIN, y);
            if (!address.isEmpty()) y += drawBlock(canvas, layout(address, CONTENT_WIDTH, 11, false, MUTED), MARGIN, y);
            y += 22;
        }
        text(canvas, "SCOPE OF WORK", MARGIN, y, 9, true, MUTED);
        return y + 25 + drawBlock(canvas, layout(quote.getString("description"), CONTENT_WIDTH, 11, false, INK), MARGIN, y + 7);
    }

    private static int continuationHeader(Canvas canvas, String number) {
        text(canvas, "VENOM HOME SOLUTIONS", MARGIN, 58, 13, true, INK);
        rightText(canvas, "QUOTE  " + number, RIGHT, 58, 11, true, INK);
        line(canvas, 76, INK);
        return 97;
    }

    private static void tableHeader(Canvas canvas, int y) {
        Paint background = new Paint();
        background.setColor(Color.rgb(240, 240, 240));
        canvas.drawRect(MARGIN, y, RIGHT, y + TABLE_HEADER_HEIGHT, background);
        text(canvas, "ITEM", MARGIN + 7, y + 18, 9, true, INK);
        rightText(canvas, "QTY", QUANTITY_COLUMN, y + 18, 9, true, INK);
        rightText(canvas, "UNIT PRICE", PRICE_COLUMN, y + 18, 9, true, INK);
        rightText(canvas, "AMOUNT", RIGHT - 7, y + 18, 9, true, INK);
    }

    private static void drawItem(Canvas canvas, JSONObject item, StaticLayout description, int y, int height) throws Exception {
        drawBlock(canvas, description, MARGIN + 7, y + 8);
        rightText(canvas, item.getString("quantity"), QUANTITY_COLUMN, y + 19, 11, false, INK);
        rightText(canvas, item.getString("unitPrice"), PRICE_COLUMN, y + 19, 11, false, INK);
        rightText(canvas, item.getString("total"), RIGHT - 7, y + 19, 11, true, INK);
        line(canvas, y + height, RULE);
    }

    private static void drawTotal(Canvas canvas, String amount, int y) {
        line(canvas, y + 13, INK);
        text(canvas, "Quoted total", MARGIN, y + 38, 17, true, INK);
        rightText(canvas, amount, RIGHT, y + 38, 17, true, INK);
    }

    private static void footer(Canvas canvas, String number, int pageNumber) {
        line(canvas, 734, RULE);
        text(canvas, number, MARGIN, 751, 9, false, MUTED);
        rightText(canvas, "Page " + pageNumber, RIGHT, 751, 9, false, MUTED);
    }

    private static TextPaint paint(int size, boolean bold, int color) {
        TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(color);
        paint.setTextSize(size);
        paint.setTypeface(Typeface.create("sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL));
        return paint;
    }

    private static StaticLayout layout(String content, int width, int size, boolean bold, int color) {
        content = content.replaceAll("\\s+", " ").trim();
        return StaticLayout.Builder.obtain(content, 0, content.length(), paint(size, bold, color), width)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setIncludePad(false).build();
    }

    private static int drawBlock(Canvas canvas, StaticLayout layout, int x, int y) {
        canvas.save();
        canvas.translate(x, y);
        layout.draw(canvas);
        canvas.restore();
        return layout.getHeight();
    }

    private static void text(Canvas canvas, String content, int x, int y, int size, boolean bold, int color) {
        canvas.drawText(content, x, y, paint(size, bold, color));
    }

    private static void rightText(Canvas canvas, String content, int x, int y, int size, boolean bold, int color) {
        TextPaint right = paint(size, bold, color);
        right.setTextAlign(Paint.Align.RIGHT);
        canvas.drawText(content, x, y, right);
    }

    private static void line(Canvas canvas, int y, int color) {
        canvas.drawLine(MARGIN, y, RIGHT, y, paint(1, false, color));
    }
}
