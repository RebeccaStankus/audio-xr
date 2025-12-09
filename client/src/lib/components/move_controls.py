with open('MapEditor.svelte', 'r') as f:
    content = f.read()

# Find and extract controls overlay block
start_marker = '   <div class="controls-overlay">'
end_marker = '   </div>\n   <div class="layout">'

start_idx = content.find(start_marker)
end_idx = content.find(end_marker)

controls_block = content[start_idx:end_idx]

# Remove from original location
new_content = content[:start_idx] + content[end_idx:]

# Find map-wrapper and insert after it
map_wrapper_marker = '      <div class="map-wrapper">\n'
insert_idx = new_content.find(map_wrapper_marker) + len(map_wrapper_marker)

# Add proper indentation (9 spaces to match map-wrapper content)
indented_controls = '\n'.join('         ' + line if line.strip() else line 
                               for line in controls_block.split('\n'))

new_content = new_content[:insert_idx] + indented_controls + '\n' + new_content[insert_idx:]

with open('MapEditor.svelte', 'w') as f:
    f.write(new_content)

print("Moved controls-overlay into map-wrapper")
